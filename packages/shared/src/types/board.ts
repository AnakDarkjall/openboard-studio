export type BoardRole = 'OWNER' | 'ADMIN' | 'EDITOR' | 'COMMENTER' | 'VIEWER';

export type SaveStatus = 'saved' | 'saving' | 'offline' | 'failed';

export type BoardFilter = 'all' | 'recent' | 'favorites';

export type BoardSort = 'updatedDesc' | 'openedDesc' | 'titleAsc' | 'createdDesc';

export type TemplateId =
  | 'blank'
  | 'brainstorming'
  | 'kanban-flow'
  | 'architecture-diagram'
  | 'user-journey'
  | 'retrospective-deck';

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  accentColor: string;
  createdAt: string;
}

export interface Folder {
  id: string;
  workspaceId: string;
  name: string;
  color: string;
  createdAt: string;
}

export interface CollaboratorPreview {
  id: string;
  name: string;
  initials: string;
  color: string;
  role: BoardRole;
  isOnline: boolean;
}

export interface ThumbnailCardPreview {
  x: number;
  y: number;
  w: number;
  h: number;
  fill: string;
  radius?: number;
}

export interface BoardMetadata {
  id: string;
  workspaceId: string;
  folderId: string | null;
  title: string;
  description: string;
  templateId: TemplateId;
  isFavorite: boolean;
  role: BoardRole;
  objectCount: number;
  collaborators: CollaboratorPreview[];
  thumbnailAccent: string;
  thumbnailBlocks: ThumbnailCardPreview[];
  createdAt: string;
  updatedAt: string;
  lastOpenedAt: string;
}

export interface BoardTemplate {
  id: TemplateId;
  name: string;
  category:
    | 'General'
    | 'Ideation'
    | 'Agile'
    | 'Engineering'
    | 'Product'
    | 'Workshop';
  description: string;
  accentColor: string;
  previewBlocks: ThumbnailCardPreview[];
}
