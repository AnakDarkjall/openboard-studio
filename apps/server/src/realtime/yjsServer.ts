import {
  hasMinBoardRole,
  type BoardObject,
  type BoardRole,
} from '@openboard/shared';
import type { FastifyInstance } from 'fastify';
import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import type { RawData, WebSocket } from 'ws';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as syncProtocol from 'y-protocols/sync';
import * as Y from 'yjs';
import { parseCookieHeader, resolveAuthFromCookies } from '../auth/middleware';
import type { BoardRepository } from '../repositories/types';

const MESSAGE_SYNC = 0;
const MESSAGE_AWARENESS = 1;

interface ClientConnection {
  socket: WebSocket;
  role: BoardRole;
  userId: string | null;
  controlledAwarenessIds: Set<number>;
}

interface BoardYjsRoom {
  boardId: string;
  doc: Y.Doc;
  awareness: awarenessProtocol.Awareness;
  clients: Set<ClientConnection>;
  persistTimer: NodeJS.Timeout | null;
  dirty: boolean;
}

function sendBinary(socket: WebSocket, payload: Uint8Array): void {
  if (socket.readyState === 1 /* WebSocket.OPEN */) {
    socket.send(payload);
  }
}

function rawDataToUint8Array(data: RawData): Uint8Array {
  if (data instanceof Uint8Array) return data;
  if (Array.isArray(data)) return Buffer.concat(data);
  return new Uint8Array(data);
}

export class YjsRoomManager {
  private readonly rooms = new Map<string, BoardYjsRoom>();
  private readonly loadingRooms = new Map<string, Promise<BoardYjsRoom>>();
  private readonly repo: BoardRepository;

  constructor(repo: BoardRepository) {
    this.repo = repo;
  }

  private extractObjectsMirror(doc: Y.Doc): Record<string, BoardObject> {
    const yObjects = doc.getMap<BoardObject>('objects');
    const result: Record<string, BoardObject> = {};
    yObjects.forEach((value, key) => {
      if (value && typeof value === 'object') {
        result[key] = value;
      }
    });
    return result;
  }

  private schedulePersist(room: BoardYjsRoom): void {
    room.dirty = true;
    if (room.persistTimer) {
      clearTimeout(room.persistTimer);
    }
    room.persistTimer = setTimeout(() => {
      room.persistTimer = null;
      void this.flushRoom(room);
    }, 350);
  }

  async flushRoom(room: BoardYjsRoom): Promise<void> {
    if (!room.dirty) return;
    room.dirty = false;
    const state = Y.encodeStateAsUpdate(room.doc);
    const objectsMirror = this.extractObjectsMirror(room.doc);
    await this.repo.saveBoardYjsState(room.boardId, state, objectsMirror);
  }

  async flushAll(): Promise<void> {
    const tasks: Promise<void>[] = [];
    for (const room of this.rooms.values()) {
      if (room.persistTimer) {
        clearTimeout(room.persistTimer);
        room.persistTimer = null;
      }
      tasks.push(this.flushRoom(room));
    }
    await Promise.all(tasks);
  }

  evictRoom(boardId: string): void {
    const room = this.rooms.get(boardId);
    if (!room) return;
    if (room.persistTimer) {
      clearTimeout(room.persistTimer);
      room.persistTimer = null;
    }
    for (const client of room.clients) {
      client.socket.close(4410, 'Board deleted');
    }
    room.awareness.destroy();
    room.doc.destroy();
    this.rooms.delete(boardId);
  }

  /**
   * Synchronize REST document mutations (e.g. JSON import or HTTP autosave)
   * into an active live Yjs room so all WebSocket peers update immediately.
   */
  syncFromObjects(boardId: string, objects: Record<string, BoardObject>): void {
    const room = this.rooms.get(boardId);
    if (!room) return;

    room.doc.transact(() => {
      const yObjects = room.doc.getMap<BoardObject>('objects');
      const incomingKeys = new Set(Object.keys(objects));

      yObjects.forEach((_val, key) => {
        if (!incomingKeys.has(key)) {
          yObjects.delete(key);
        }
      });

      for (const [key, value] of Object.entries(objects)) {
        const existing = yObjects.get(key);
        if (!existing || existing.updatedAt !== value.updatedAt) {
          yObjects.set(key, value);
        }
      }
    }, 'http-sync');
  }

  private async getOrLoadRoom(boardId: string): Promise<BoardYjsRoom> {
    const existing = this.rooms.get(boardId);
    if (existing) return existing;

    const inflight = this.loadingRooms.get(boardId);
    if (inflight) return inflight;

    const loadPromise = (async () => {
      const doc = new Y.Doc();
      const savedYjsState = await this.repo.getBoardYjsState(boardId);
      if (savedYjsState && savedYjsState.byteLength > 0) {
        Y.applyUpdate(doc, savedYjsState, 'bootstrap');
      } else {
        // Hydrate initial Y.Map('objects') from relational JSON document
        const boardData = await this.repo.getBoardWithDocument(boardId);
        if (boardData) {
          doc.transact(() => {
            const yObjects = doc.getMap<BoardObject>('objects');
            for (const [id, obj] of Object.entries(boardData.document.objects)) {
              yObjects.set(id, obj);
            }
          }, 'bootstrap');
        }
      }

      const awareness = new awarenessProtocol.Awareness(doc);
      awareness.setLocalState(null);

      const room: BoardYjsRoom = {
        boardId,
        doc,
        awareness,
        clients: new Set(),
        persistTimer: null,
        dirty: false,
      };

      doc.on('update', (update: Uint8Array, origin: unknown) => {
        if (origin === 'bootstrap') return;

        // Broadcast Yjs update to all other connected clients in the room
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, MESSAGE_SYNC);
        syncProtocol.writeUpdate(encoder, update);
        const msg = encoding.toUint8Array(encoder);

        for (const client of room.clients) {
          if (client !== origin) {
            sendBinary(client.socket, msg);
          }
        }

        this.schedulePersist(room);
      });

      awareness.on(
        'update',
        (
          changes: { added: number[]; updated: number[]; removed: number[] },
          origin: unknown
        ) => {
          const changedClients = [
            ...changes.added,
            ...changes.updated,
            ...changes.removed,
          ];
          if (origin && typeof origin === 'object' && 'controlledAwarenessIds' in origin) {
            const client = origin as ClientConnection;
            for (const id of changes.added) {
              client.controlledAwarenessIds.add(id);
            }
            for (const id of changes.removed) {
              client.controlledAwarenessIds.delete(id);
            }
          }

          const encoder = encoding.createEncoder();
          encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
          encoding.writeVarUint8Array(
            encoder,
            awarenessProtocol.encodeAwarenessUpdate(awareness, changedClients)
          );
          const msg = encoding.toUint8Array(encoder);
          for (const client of room.clients) {
            sendBinary(client.socket, msg);
          }
        }
      );

      this.rooms.set(boardId, room);
      this.loadingRooms.delete(boardId);
      return room;
    })();

    this.loadingRooms.set(boardId, loadPromise);
    return loadPromise;
  }

  registerRoutes(app: FastifyInstance): void {
    app.get<{
      Params: { boardId: string };
      Querystring: { share?: string; shareToken?: string };
    }>('/ws/boards/:boardId', { websocket: true }, async (socket, request) => {
      const boardId = request.params.boardId;
      const cookies = parseCookieHeader(request.headers.cookie);
      const authCtx = await resolveAuthFromCookies(cookies, this.repo);
      const shareToken =
        request.query.share?.trim() || request.query.shareToken?.trim() || undefined;

      const access = await this.repo.resolveBoardAccess(
        boardId,
        authCtx.user?.id ?? null,
        shareToken
      );

      if (!access) {
        socket.close(authCtx.user ? 4403 : 4401, 'Unauthorized board access');
        return;
      }

      const room = await this.getOrLoadRoom(boardId);
      const client: ClientConnection = {
        socket,
        role: access.role,
        userId: authCtx.user?.id ?? null,
        controlledAwarenessIds: new Set(),
      };
      room.clients.add(client);

      // Step 1: Send server's initial Yjs SyncStep1 + existing Awareness states
      const syncEncoder = encoding.createEncoder();
      encoding.writeVarUint(syncEncoder, MESSAGE_SYNC);
      syncProtocol.writeSyncStep1(syncEncoder, room.doc);
      sendBinary(socket, encoding.toUint8Array(syncEncoder));

      const awarenessStates = room.awareness.getStates();
      if (awarenessStates.size > 0) {
        const awEncoder = encoding.createEncoder();
        encoding.writeVarUint(awEncoder, MESSAGE_AWARENESS);
        encoding.writeVarUint8Array(
          awEncoder,
          awarenessProtocol.encodeAwarenessUpdate(
            room.awareness,
            Array.from(awarenessStates.keys())
          )
        );
        sendBinary(socket, encoding.toUint8Array(awEncoder));
      }

      socket.on('message', (raw: RawData) => {
        try {
          const buf = rawDataToUint8Array(raw);
          if (buf.byteLength === 0) return;

          const decoder = decoding.createDecoder(buf);
          const messageType = decoding.readVarUint(decoder);

          if (messageType === MESSAGE_SYNC) {
            // Peek sync sub-message type before applying to enforce backend RBAC
            const peekDecoder = decoding.clone(decoder);
            const syncSubType = decoding.readVarUint(peekDecoder);

            const isMutation =
              syncSubType === syncProtocol.messageYjsSyncStep2 ||
              syncSubType === syncProtocol.messageYjsUpdate;

            if (isMutation && !hasMinBoardRole(client.role, 'EDITOR')) {
              // Drop read-only client's write attempt strictly on the backend!
              return;
            }

            const encoder = encoding.createEncoder();
            encoding.writeVarUint(encoder, MESSAGE_SYNC);
            syncProtocol.readSyncMessage(decoder, encoder, room.doc, client);
            if (encoding.length(encoder) > 1) {
              sendBinary(socket, encoding.toUint8Array(encoder));
            }
          } else if (messageType === MESSAGE_AWARENESS) {
            const update = decoding.readVarUint8Array(decoder);
            awarenessProtocol.applyAwarenessUpdate(room.awareness, update, client);
          }
        } catch {
          // Ignore malformed frames without crashing the room
        }
      });

      socket.on('close', () => {
        room.clients.delete(client);
        if (client.controlledAwarenessIds.size > 0) {
          awarenessProtocol.removeAwarenessStates(
            room.awareness,
            Array.from(client.controlledAwarenessIds),
            null
          );
        }
        if (room.clients.size === 0) {
          void this.flushRoom(room).then(() => {
            if (room.clients.size === 0) {
              room.awareness.destroy();
              room.doc.destroy();
              this.rooms.delete(boardId);
            }
          });
        }
      });
    });
  }
}
