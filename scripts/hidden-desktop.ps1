# Runs the command line in $env:HIDDEN_DESKTOP_COMMAND on a new Windows desktop nobody sees, and exits with its exit
# code. Everything it starts opens its windows there too, so none of them show up or take the focus.
# Used by scripts/hidden-screen.mjs, which passes its own process id: when that process or this one is killed, everything
# on the hidden desktop is ended as well, because nobody could see or close what was left there.
param([Parameter(Mandatory)][int]$OwnerId)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;

public static class HiddenDesktop {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct StartupInfo {
    public int size; public string reserved, desktop, title;
    public int x, y, width, height, columns, rows, fill, flags;
    public short show, reservedSize; public IntPtr reservedData, stdin, stdout, stderr;
  }
  [StructLayout(LayoutKind.Sequential)]
  struct ProcessInfo { public IntPtr process, thread; public int processId, threadId; }
  // JOBOBJECT_EXTENDED_LIMIT_INFORMATION; only `flags` is used.
  [StructLayout(LayoutKind.Sequential)]
  struct JobLimits {
    public long processTime, jobTime; public uint flags; public UIntPtr minSet, maxSet; public uint activeProcesses;
    public UIntPtr affinity; public uint priority, scheduling;
    public ulong io1, io2, io3, io4, io5, io6; public UIntPtr processMemory, jobMemory, peakProcess, peakJob;
  }

  [DllImport("user32", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern IntPtr CreateDesktopW(string name, IntPtr device, IntPtr mode, int flags, uint access, IntPtr security);
  [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern bool CreateProcessW(string app, StringBuilder command, IntPtr processSecurity, IntPtr threadSecurity, bool inherit, uint flags, IntPtr env, string folder, ref StartupInfo startup, out ProcessInfo info);
  [DllImport("kernel32", SetLastError = true)] static extern IntPtr CreateJobObjectW(IntPtr security, IntPtr name);
  [DllImport("kernel32", SetLastError = true)] static extern bool SetInformationJobObject(IntPtr job, int kind, ref JobLimits limits, int size);
  [DllImport("kernel32", SetLastError = true)] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
  [DllImport("kernel32", SetLastError = true)] static extern uint ResumeThread(IntPtr thread);
  [DllImport("kernel32", SetLastError = true)] static extern bool TerminateProcess(IntPtr process, int code);
  [DllImport("kernel32", SetLastError = true)] static extern IntPtr OpenProcess(uint access, bool inherit, int id);
  [DllImport("kernel32", SetLastError = true)] static extern uint WaitForMultipleObjects(uint count, IntPtr[] handles, bool all, uint ms);
  [DllImport("kernel32", SetLastError = true)] static extern bool GetExitCodeProcess(IntPtr process, out int code);
  [DllImport("kernel32")] static extern IntPtr GetStdHandle(int which);
  [DllImport("kernel32")] static extern bool SetHandleInformation(IntPtr handle, int mask, int flags);

  static void Check(bool ok) { if (!ok) throw new Win32Exception(); }

  // The desktop and job handles stay open until this process exits: that closes the desktop and ends the job.
  public static int Run(string command, string folder, int ownerId) {
    const uint GenericAll = 0x10000000, Synchronize = 0x100000, KillOnJobClose = 0x2000, CreateSuspended = 0x4;
    IntPtr owner = OpenProcess(Synchronize, false, ownerId);
    Check(owner != IntPtr.Zero);

    string desktop = "dnd-splitter-e2e-" + Guid.NewGuid().ToString("N");
    Check(CreateDesktopW(desktop, IntPtr.Zero, IntPtr.Zero, 0, GenericAll, IntPtr.Zero) != IntPtr.Zero);

    IntPtr job = CreateJobObjectW(IntPtr.Zero, IntPtr.Zero);
    Check(job != IntPtr.Zero);
    JobLimits limits = new JobLimits();
    limits.flags = KillOnJobClose;
    Check(SetInformationJobObject(job, 9, ref limits, Marshal.SizeOf(typeof(JobLimits))));

    StartupInfo startup = new StartupInfo();
    startup.size = Marshal.SizeOf(typeof(StartupInfo));
    startup.desktop = desktop;
    startup.flags = 0x100; // use the three handles below
    startup.stdin = GetStdHandle(-10); startup.stdout = GetStdHandle(-11); startup.stderr = GetStdHandle(-12);
    foreach (IntPtr handle in new[] { startup.stdin, startup.stdout, startup.stderr }) SetHandleInformation(handle, 1, 1);

    ProcessInfo info;
    // Suspended until it is in the job, so nothing it starts can escape the job.
    Check(CreateProcessW(null, new StringBuilder(command), IntPtr.Zero, IntPtr.Zero, true, CreateSuspended, IntPtr.Zero, folder, ref startup, out info));
    if (!AssignProcessToJobObject(job, info.process)) {
      Win32Exception error = new Win32Exception();
      TerminateProcess(info.process, 1);
      throw error;
    }
    Check(ResumeThread(info.thread) != 0xFFFFFFFF);

    uint ended = WaitForMultipleObjects(2, new[] { info.process, owner }, false, 0xFFFFFFFF);
    Check(ended != 0xFFFFFFFF);
    if (ended != 0) return 1;
    int code;
    Check(GetExitCodeProcess(info.process, out code));
    return code;
  }
}
'@
$command = $env:HIDDEN_DESKTOP_COMMAND
Remove-Item Env:HIDDEN_DESKTOP_COMMAND
exit [HiddenDesktop]::Run($command, (Get-Location).ProviderPath, $OwnerId)
