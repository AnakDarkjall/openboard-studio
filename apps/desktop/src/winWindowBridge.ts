import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import type { WinRect } from './winWindowMath.js';

export {
  computeDwmCompensatedRect,
  parseHwndFromCaptureSourceId,
  type WinRect,
} from './winWindowMath.js';

export interface NativeDesktopWindowInfo {
  hwnd: number;
  pid: number;
  processName: string;
  title: string;
  minimized: boolean;
  maximized: boolean;
  rect: WinRect;
}

export interface NativeWindowSyncResult {
  ok: boolean;
  accessDenied?: boolean;
  notFound?: boolean;
  rect?: WinRect;
  error?: string;
}

export interface NativeWindowCheckResult {
  ok: boolean;
  alive: boolean;
  minimized: boolean;
  title: string;
  foregroundHwnd: number;
  rect?: WinRect;
}

export interface NativeWindowLaunchResult {
  ok: boolean;
  window?: NativeDesktopWindowInfo;
  error?: string;
}

const POWERSHELL_BRIDGE_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$csCode = @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

public class OpenBoardWin32Helper {
  [StructLayout(LayoutKind.Sequential)]
  public struct RECT {
    public int Left;
    public int Top;
    public int Right;
    public int Bottom;
  }

  public class WinInfo {
    public long hwnd;
    public int pid;
    public string processName;
    public string title;
    public bool minimized;
    public bool maximized;
    public int x;
    public int y;
    public int width;
    public int height;
  }

  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

  [DllImport("user32.dll")]
  public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

  [DllImport("user32.dll")]
  public static extern bool IsWindow(IntPtr hWnd);

  [DllImport("user32.dll")]
  public static extern bool IsWindowVisible(IntPtr hWnd);

  [DllImport("user32.dll")]
  public static extern bool IsIconic(IntPtr hWnd);

  [DllImport("user32.dll")]
  public static extern bool IsZoomed(IntPtr hWnd);

  [DllImport("user32.dll")]
  public static extern IntPtr GetForegroundWindow();

  [DllImport("user32.dll")]
  public static extern bool SetForegroundWindow(IntPtr hWnd);

  [DllImport("user32.dll")]
  public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

  [DllImport("user32.dll", SetLastError = true)]
  public static extern bool SetWindowPos(
    IntPtr hWnd,
    IntPtr hWndInsertAfter,
    int X,
    int Y,
    int cx,
    int cy,
    uint uFlags
  );

  [DllImport("user32.dll")]
  public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  public static extern int GetWindowTextLength(IntPtr hWnd);

  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

  [DllImport("user32.dll")]
  public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

  [DllImport("user32.dll")]
  public static extern int GetWindowLong(IntPtr hWnd, int nIndex);

  [DllImport("user32.dll")]
  public static extern IntPtr GetWindow(IntPtr hWnd, uint uCmd);

  [DllImport("user32.dll")]
  public static extern bool SetProcessDPIAware();

  [DllImport("user32.dll")]
  public static extern bool SetProcessDpiAwarenessContext(IntPtr dpiContext);

  [DllImport("user32.dll")]
  public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr dpiContext);

  [DllImport("dwmapi.dll")]
  public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);

  [DllImport("dwmapi.dll")]
  public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out RECT pvAttribute, int cbAttribute);

  public const int GWL_EXSTYLE = -20;
  public const int WS_EX_TOOLWINDOW = 0x00000080;
  public const uint GW_OWNER = 4;
  public const int DWMWA_EXTENDED_FRAME_BOUNDS = 9;
  public const int DWMWA_CLOAKED = 14;
  public const int SW_RESTORE = 9;
  public const uint SWP_NOSIZE = 0x0001;
  public const uint SWP_NOMOVE = 0x0002;
  public const uint SWP_NOZORDER = 0x0004;
  public const uint SWP_NOACTIVATE = 0x0010;
  public const uint SWP_SHOWWINDOW = 0x0040;

  public static void InitDpi() {
    try {
      SetProcessDpiAwarenessContext(new IntPtr(-4));
    } catch {
      try { SetProcessDPIAware(); } catch {}
    }
    try {
      SetThreadDpiAwarenessContext(new IntPtr(-4));
    } catch {}
  }

  public static string ReadTitle(IntPtr hWnd) {
    int len = GetWindowTextLength(hWnd);
    if (len <= 0) return "";
    StringBuilder sb = new StringBuilder(len + 1);
    GetWindowText(hWnd, sb, sb.Capacity);
    return sb.ToString();
  }

  public static string ReadClass(IntPtr hWnd) {
    StringBuilder sb = new StringBuilder(128);
    GetClassName(hWnd, sb, sb.Capacity);
    return sb.ToString();
  }

  public static string ReadProcessName(int pid) {
    try {
      using (Process p = Process.GetProcessById(pid)) {
        return p.ProcessName ?? "";
      }
    } catch {
      return "";
    }
  }

  public static bool IsCloaked(IntPtr hWnd) {
    int cloaked = 0;
    try {
      int hr = DwmGetWindowAttribute(hWnd, DWMWA_CLOAKED, out cloaked, Marshal.SizeOf(typeof(int)));
      return hr == 0 && cloaked != 0;
    } catch {
      return false;
    }
  }

  public static List<WinInfo> ListWindows(int excludePid) {
    List<WinInfo> result = new List<WinInfo>();
    EnumWindows(delegate(IntPtr hWnd, IntPtr lParam) {
      if (!IsWindowVisible(hWnd)) return true;
      if (IsCloaked(hWnd)) return true;

      int exStyle = GetWindowLong(hWnd, GWL_EXSTYLE);
      if ((exStyle & WS_EX_TOOLWINDOW) != 0) return true;
      if (GetWindow(hWnd, GW_OWNER) != IntPtr.Zero) return true;

      string title = ReadTitle(hWnd);
      if (string.IsNullOrWhiteSpace(title)) return true;

      string cls = ReadClass(hWnd);
      if (cls == "Progman" || cls == "WorkerW" || cls == "Shell_TrayWnd" || cls == "Shell_SecondaryTrayWnd") {
        return true;
      }

      uint pid = 0;
      GetWindowThreadProcessId(hWnd, out pid);
      if (excludePid > 0 && (int)pid == excludePid) return true;

      RECT r;
      if (!GetWindowRect(hWnd, out r)) return true;
      int w = r.Right - r.Left;
      int h = r.Bottom - r.Top;
      bool minimized = IsIconic(hWnd);
      if (!minimized && (w < 60 || h < 40)) return true;

      WinInfo info = new WinInfo();
      info.hwnd = hWnd.ToInt64();
      info.pid = (int)pid;
      info.processName = ReadProcessName((int)pid);
      info.title = title;
      info.minimized = minimized;
      info.maximized = IsZoomed(hWnd);
      info.x = r.Left;
      info.y = r.Top;
      info.width = w;
      info.height = h;
      result.Add(info);
      return true;
    }, IntPtr.Zero);
    return result;
  }

  public static int SyncWindow(long hwndVal, int x, int y, int width, int height, bool topmost, bool focus) {
    IntPtr hWnd = new IntPtr(hwndVal);
    if (!IsWindow(hWnd)) return -2;

    if (IsIconic(hWnd) || IsZoomed(hWnd)) {
      ShowWindow(hWnd, SW_RESTORE);
    }

    int padLeft = 0;
    int padTop = 0;
    int padRight = 0;
    int padBottom = 0;
    RECT outerRect;
    RECT visibleRect;
    if (GetWindowRect(hWnd, out outerRect)) {
      int hr = DwmGetWindowAttribute(hWnd, DWMWA_EXTENDED_FRAME_BOUNDS, out visibleRect, Marshal.SizeOf(typeof(RECT)));
      if (hr == 0) {
        padLeft = Math.Max(0, Math.Min(24, visibleRect.Left - outerRect.Left));
        padTop = Math.Max(0, Math.Min(24, visibleRect.Top - outerRect.Top));
        padRight = Math.Max(0, Math.Min(24, outerRect.Right - visibleRect.Right));
        padBottom = Math.Max(0, Math.Min(24, outerRect.Bottom - visibleRect.Bottom));
      }
    }

    int adjX = x - padLeft;
    int adjY = y - padTop;
    int adjW = Math.Max(140, width + padLeft + padRight);
    int adjH = Math.Max(100, height + padTop + padBottom);

    IntPtr zAfter = topmost ? new IntPtr(-1) : new IntPtr(-2);
    uint flags = SWP_SHOWWINDOW | (focus ? 0u : SWP_NOACTIVATE);

    bool ok = SetWindowPos(hWnd, zAfter, adjX, adjY, adjW, adjH, flags);
    if (!ok) {
      int err = Marshal.GetLastWin32Error();
      return err == 5 ? -5 : -1;
    }

    if (focus) {
      SetForegroundWindow(hWnd);
    }
    return 0;
  }

  public static bool ReleaseWindow(long hwndVal, long behindHwndVal) {
    IntPtr hWnd = new IntPtr(hwndVal);
    if (!IsWindow(hWnd)) return true;
    // 1. Drop HWND_TOPMOST cleanly
    bool ok = SetWindowPos(hWnd, new IntPtr(-2), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
    // 2. If requested, immediately tuck hWnd directly behind OpenBoard Studio
    //    (keeps window non-minimized so Live 60 FPS Mirror keeps rendering!)
    if (behindHwndVal > 0) {
      IntPtr host = new IntPtr(behindHwndVal);
      if (IsWindow(host) && host != hWnd) {
        SetWindowPos(hWnd, host, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
      }
    }
    return ok;
  }

  public static bool FocusWindow(long hwndVal) {
    IntPtr hWnd = new IntPtr(hwndVal);
    if (!IsWindow(hWnd)) return false;
    if (IsIconic(hWnd)) {
      ShowWindow(hWnd, SW_RESTORE);
    }
    return SetForegroundWindow(hWnd);
  }
}
'@

Add-Type -TypeDefinition $csCode -Language CSharp
[OpenBoardWin32Helper]::InitDpi()

Write-Output '{"ready":true}'

while (($line = [Console]::In.ReadLine()) -ne $null) {
  if ([string]::IsNullOrWhiteSpace($line)) { continue }
  $reqId = 0
  try {
    $req = $line | ConvertFrom-Json
    $reqId = $req.id
    $cmd = $req.cmd

    if ($cmd -eq 'list') {
      $exPid = if ($req.excludePid) { [int]$req.excludePid } else { 0 }
      $wins = [OpenBoardWin32Helper]::ListWindows($exPid)
      $mapped = @()
      foreach ($w in $wins) {
        $mapped += @{
          hwnd = $w.hwnd
          pid = $w.pid
          processName = $w.processName
          title = $w.title
          minimized = $w.minimized
          maximized = $w.maximized
          rect = @{ x = $w.x; y = $w.y; width = $w.width; height = $w.height }
        }
      }
      $resp = @{ id = $reqId; ok = $true; windows = $mapped }
      Write-Output ($resp | ConvertTo-Json -Compress -Depth 5)
    }
    elseif ($cmd -eq 'sync') {
      $code = [OpenBoardWin32Helper]::SyncWindow(
        [long]$req.hwnd,
        [int]$req.x,
        [int]$req.y,
        [int]$req.width,
        [int]$req.height,
        [bool]$req.topmost,
        [bool]$req.focus
      )
      if ($code -eq 0) {
        $r = New-Object OpenBoardWin32Helper+RECT
        [void][OpenBoardWin32Helper]::GetWindowRect([IntPtr][long]$req.hwnd, [ref]$r)
        $resp = @{
          id = $reqId
          ok = $true
          rect = @{ x = $r.Left; y = $r.Top; width = ($r.Right - $r.Left); height = ($r.Bottom - $r.Top) }
        }
      } elseif ($code -eq -5) {
        $resp = @{ id = $reqId; ok = $false; accessDenied = $true; error = 'Aplikasi berjalan dengan hak Administrator (UIPI Windows).' }
      } elseif ($code -eq -2) {
        $resp = @{ id = $reqId; ok = $false; notFound = $true; error = 'Jendela aplikasi sudah ditutup.' }
      } else {
        $resp = @{ id = $reqId; ok = $false; error = 'Gagal menyinkronkan posisi jendela.' }
      }
      Write-Output ($resp | ConvertTo-Json -Compress -Depth 4)
    }
    elseif ($cmd -eq 'release') {
      $behind = if ($req.behindHwnd) { [long]$req.behindHwnd } else { 0 }
      $ok = [OpenBoardWin32Helper]::ReleaseWindow([long]$req.hwnd, $behind)
      $resp = @{ id = $reqId; ok = $ok }
      Write-Output ($resp | ConvertTo-Json -Compress)
    }
    elseif ($cmd -eq 'focus') {
      $ok = [OpenBoardWin32Helper]::FocusWindow([long]$req.hwnd)
      $resp = @{ id = $reqId; ok = $ok }
      Write-Output ($resp | ConvertTo-Json -Compress)
    }
    elseif ($cmd -eq 'check') {
      $h = [IntPtr][long]$req.hwnd
      $alive = [OpenBoardWin32Helper]::IsWindow($h)
      $fg = [OpenBoardWin32Helper]::GetForegroundWindow().ToInt64()
      if ($alive) {
        $r = New-Object OpenBoardWin32Helper+RECT
        [void][OpenBoardWin32Helper]::GetWindowRect($h, [ref]$r)
        $resp = @{
          id = $reqId
          ok = $true
          alive = $true
          minimized = [OpenBoardWin32Helper]::IsIconic($h)
          title = [OpenBoardWin32Helper]::ReadTitle($h)
          foregroundHwnd = $fg
          rect = @{ x = $r.Left; y = $r.Top; width = ($r.Right - $r.Left); height = ($r.Bottom - $r.Top) }
        }
      } else {
        $resp = @{ id = $reqId; ok = $true; alive = $false; minimized = $false; title = ''; foregroundHwnd = $fg }
      }
      Write-Output ($resp | ConvertTo-Json -Compress -Depth 4)
    }
    elseif ($cmd -eq 'launch') {
      $exPid = if ($req.excludePid) { [int]$req.excludePid } else { 0 }
      $beforeList = [OpenBoardWin32Helper]::ListWindows($exPid)
      $beforeSet = New-Object 'System.Collections.Generic.HashSet[long]'
      foreach ($bw in $beforeList) { [void]$beforeSet.Add($bw.hwnd) }

      $psi = New-Object System.Diagnostics.ProcessStartInfo
      $psi.FileName = [string]$req.targetPath
      $psi.UseShellExecute = $true
      $proc = [System.Diagnostics.Process]::Start($psi)
      $launchedPid = if ($proc) { $proc.Id } else { 0 }

      $foundWin = $null
      for ($i = 0; $i -lt 25; $i++) {
        Start-Sleep -Milliseconds 200
        $afterList = [OpenBoardWin32Helper]::ListWindows($exPid)
        foreach ($aw in $afterList) {
          if (-not $beforeSet.Contains($aw.hwnd)) {
            $foundWin = $aw
            break
          }
          if ($launchedPid -gt 0 -and $aw.pid -eq $launchedPid) {
            $foundWin = $aw
            break
          }
        }
        if ($foundWin -ne $null) { break }
      }

      if ($foundWin -ne $null) {
        $resp = @{
          id = $reqId
          ok = $true
          window = @{
            hwnd = $foundWin.hwnd
            pid = $foundWin.pid
            processName = $foundWin.processName
            title = $foundWin.title
            minimized = $foundWin.minimized
            maximized = $foundWin.maximized
            rect = @{ x = $foundWin.x; y = $foundWin.y; width = $foundWin.width; height = $foundWin.height }
          }
        }
      } else {
        $resp = @{ id = $reqId; ok = $false; error = 'Aplikasi diluncurkan, tetapi jendela utamanya belum terdeteksi. Klik Refresh di daftar jendela.' }
      }
      Write-Output ($resp | ConvertTo-Json -Compress -Depth 5)
    }
    elseif ($cmd -eq 'quit') {
      break
    }
    else {
      $resp = @{ id = $reqId; ok = $false; error = 'Unknown command' }
      Write-Output ($resp | ConvertTo-Json -Compress)
    }
  } catch {
    $errResp = @{ id = $reqId; ok = $false; error = $_.Exception.Message }
    Write-Output ($errResp | ConvertTo-Json -Compress)
  }
}
`;

interface PendingRequest {
  resolve: (value: Record<string, unknown>) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

export class WinWindowBridge {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private startPromise: Promise<void> | null = null;
  private nextReqId = 1;
  private pending = new Map<number, PendingRequest>();
  private trackedTopmostHwnds = new Set<number>();

  private ensureStarted(): Promise<void> {
    if (process.platform !== 'win32') {
      return Promise.reject(
        new Error('Windows Native Window Bridge hanya tersedia di Windows.')
      );
    }
    if (this.proc && !this.proc.killed && this.startPromise) {
      return this.startPromise;
    }

    this.startPromise = new Promise<void>((resolve, reject) => {
      const scriptDir = path.join(os.tmpdir(), 'openboard-desktop');
      fs.mkdirSync(scriptDir, { recursive: true });
      const scriptPath = path.join(scriptDir, 'win32-window-bridge.ps1');
      fs.writeFileSync(scriptPath, `\uFEFF${POWERSHELL_BRIDGE_SCRIPT}`, 'utf8');

      const child = spawn(
        'powershell.exe',
        [
          '-NoLogo',
          '-NoProfile',
          '-NonInteractive',
          '-ExecutionPolicy',
          'Bypass',
          '-WindowStyle',
          'Hidden',
          '-File',
          scriptPath,
        ],
        {
          stdio: ['pipe', 'pipe', 'pipe'],
          windowsHide: true,
        }
      );

      this.proc = child;
      let isReady = false;

      const readyTimeout = setTimeout(() => {
        if (!isReady) {
          this.cleanupProcess();
          reject(new Error('Timeout initializing Windows Win32 window bridge'));
        }
      }, 15_000);

      const rl = readline.createInterface({ input: child.stdout });
      rl.on('line', (line) => {
        const trimmed = line.trim();
        if (!trimmed) return;
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(trimmed) as Record<string, unknown>;
        } catch {
          return;
        }
        if (parsed.ready === true && !isReady) {
          isReady = true;
          clearTimeout(readyTimeout);
          resolve();
          return;
        }
        const id = typeof parsed.id === 'number' ? parsed.id : 0;
        const entry = this.pending.get(id);
        if (entry) {
          clearTimeout(entry.timer);
          this.pending.delete(id);
          entry.resolve(parsed);
        }
      });

      child.on('exit', () => {
        clearTimeout(readyTimeout);
        this.cleanupProcess();
        if (!isReady) {
          reject(new Error('Windows Win32 bridge exited before ready'));
        }
      });

      child.on('error', (err) => {
        clearTimeout(readyTimeout);
        this.cleanupProcess();
        if (!isReady) reject(err);
      });
    });

    return this.startPromise;
  }

  private cleanupProcess(): void {
    for (const [, entry] of this.pending) {
      clearTimeout(entry.timer);
      entry.reject(new Error('Windows Win32 bridge stopped'));
    }
    this.pending.clear();
    this.proc = null;
    this.startPromise = null;
  }

  private async sendCommand(
    payload: Record<string, unknown>,
    timeoutMs = 6000
  ): Promise<Record<string, unknown>> {
    await this.ensureStarted();
    const child = this.proc;
    if (!child || child.killed || !child.stdin.writable) {
      throw new Error('Windows Win32 bridge unavailable');
    }
    const id = this.nextReqId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Win32 command "${String(payload.cmd)}" timed out`));
      }, timeoutMs);

      this.pending.set(id, { resolve, reject, timer });
      child.stdin.write(`${JSON.stringify({ ...payload, id })}\n`, 'utf8');
    });
  }

  async listWindows(excludePid = process.pid): Promise<NativeDesktopWindowInfo[]> {
    const res = await this.sendCommand({ cmd: 'list', excludePid }, 8000);
    if (!res.ok || !Array.isArray(res.windows)) return [];
    return res.windows as NativeDesktopWindowInfo[];
  }

  async syncWindow(params: {
    hwnd: number;
    rect: WinRect;
    topmost: boolean;
    focus: boolean;
  }): Promise<NativeWindowSyncResult> {
    if (!Number.isSafeInteger(params.hwnd) || params.hwnd <= 0) {
      return { ok: false, notFound: true, error: 'HWND tidak valid.' };
    }
    const res = await this.sendCommand({
      cmd: 'sync',
      hwnd: params.hwnd,
      x: Math.round(params.rect.x),
      y: Math.round(params.rect.y),
      width: Math.max(140, Math.round(params.rect.width)),
      height: Math.max(100, Math.round(params.rect.height)),
      topmost: params.topmost,
      focus: params.focus,
    });

    if (res.ok) {
      if (params.topmost) {
        this.trackedTopmostHwnds.add(params.hwnd);
      } else {
        this.trackedTopmostHwnds.delete(params.hwnd);
      }
      return {
        ok: true,
        rect: res.rect as WinRect | undefined,
      };
    }
    if (res.notFound) {
      this.trackedTopmostHwnds.delete(params.hwnd);
    }
    return {
      ok: false,
      accessDenied: Boolean(res.accessDenied),
      notFound: Boolean(res.notFound),
      error: typeof res.error === 'string' ? res.error : 'Gagal sync jendela.',
    };
  }

  async releaseWindow(hwnd: number, behindHwnd = 0): Promise<boolean> {
    if (!Number.isSafeInteger(hwnd) || hwnd <= 0) return false;
    this.trackedTopmostHwnds.delete(hwnd);
    try {
      const res = await this.sendCommand({
        cmd: 'release',
        hwnd,
        behindHwnd: Number.isSafeInteger(behindHwnd) && behindHwnd > 0 ? behindHwnd : 0,
      });
      return Boolean(res.ok);
    } catch {
      return false;
    }
  }

  async focusWindow(hwnd: number): Promise<boolean> {
    if (!Number.isSafeInteger(hwnd) || hwnd <= 0) return false;
    try {
      const res = await this.sendCommand({ cmd: 'focus', hwnd });
      return Boolean(res.ok);
    } catch {
      return false;
    }
  }

  async checkWindow(hwnd: number): Promise<NativeWindowCheckResult> {
    if (!Number.isSafeInteger(hwnd) || hwnd <= 0) {
      return { ok: false, alive: false, minimized: false, title: '', foregroundHwnd: 0 };
    }
    try {
      const res = await this.sendCommand({ cmd: 'check', hwnd });
      return {
        ok: Boolean(res.ok),
        alive: Boolean(res.alive),
        minimized: Boolean(res.minimized),
        title: typeof res.title === 'string' ? res.title : '',
        foregroundHwnd:
          typeof res.foregroundHwnd === 'number' ? res.foregroundHwnd : 0,
        rect: res.rect as WinRect | undefined,
      };
    } catch {
      return { ok: false, alive: false, minimized: false, title: '', foregroundHwnd: 0 };
    }
  }

  async launchApp(
    targetPath: string,
    excludePid = process.pid
  ): Promise<NativeWindowLaunchResult> {
    const trimmed = targetPath.trim();
    if (!trimmed) {
      return { ok: false, error: 'Path aplikasi kosong.' };
    }
    try {
      const res = await this.sendCommand(
        { cmd: 'launch', targetPath: trimmed, excludePid },
        12_000
      );
      if (res.ok && res.window) {
        return {
          ok: true,
          window: res.window as NativeDesktopWindowInfo,
        };
      }
      return {
        ok: false,
        error:
          typeof res.error === 'string'
            ? res.error
            : 'Gagal meluncurkan aplikasi.',
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Gagal meluncurkan aplikasi.',
      };
    }
  }

  async releaseAllTracked(): Promise<void> {
    const hwnds = Array.from(this.trackedTopmostHwnds);
    this.trackedTopmostHwnds.clear();
    if (!this.proc || this.proc.killed || hwnds.length === 0) return;
    await Promise.all(
      hwnds.map((hwnd) =>
        this.sendCommand({ cmd: 'release', hwnd }, 2000).catch(() => {})
      )
    );
  }

  getTrackedTopmostHwnds(): number[] {
    return Array.from(this.trackedTopmostHwnds);
  }

  shutdown(): void {
    const child = this.proc;
    if (!child || child.killed) return;
    const hwnds = Array.from(this.trackedTopmostHwnds);
    this.trackedTopmostHwnds.clear();
    try {
      if (child.stdin.writable) {
        for (const hwnd of hwnds) {
          child.stdin.write(
            `${JSON.stringify({ id: this.nextReqId++, cmd: 'release', hwnd })}\n`,
            'utf8'
          );
        }
        child.stdin.write(`${JSON.stringify({ id: this.nextReqId++, cmd: 'quit' })}\n`, 'utf8');
        child.stdin.end();
      }
    } catch {
      // ignore pipe write error on shutdown
    }
    setTimeout(() => {
      try {
        if (!child.killed) child.kill();
      } catch {
        // ignore
      }
    }, 350);
    this.cleanupProcess();
  }
}
