"""Sample the Windows working set of a browser process and its descendants."""

import ctypes as c
import sys
import time
from ctypes import wintypes as w


class ProcessEntry(c.Structure):
    _fields_ = [
        ('size', w.DWORD), ('usage', w.DWORD), ('pid', w.DWORD), ('heap', c.c_size_t),
        ('module', w.DWORD), ('threads', w.DWORD), ('parent', w.DWORD),
        ('priority', w.LONG), ('flags', w.DWORD), ('name', w.WCHAR * 260),
    ]


class MemoryCounters(c.Structure):
    _fields_ = [('size', w.DWORD), ('faults', w.DWORD)] + [
        (name, c.c_size_t) for name in ('peak', 'rss', 'peakPaged', 'paged', 'peakNonPaged',
                                       'nonPaged', 'pagefile', 'peakPagefile')
    ]


kernel = c.WinDLL('kernel32', use_last_error=True)
psapi = c.WinDLL('psapi', use_last_error=True)
kernel.CreateToolhelp32Snapshot.argtypes = [w.DWORD, w.DWORD]
kernel.CreateToolhelp32Snapshot.restype = w.HANDLE
for fn in (kernel.Process32FirstW, kernel.Process32NextW):
    fn.argtypes = [w.HANDLE, c.POINTER(ProcessEntry)]
    fn.restype = w.BOOL
kernel.OpenProcess.argtypes = [w.DWORD, w.BOOL, w.DWORD]
kernel.OpenProcess.restype = w.HANDLE
kernel.CloseHandle.argtypes = [w.HANDLE]
psapi.GetProcessMemoryInfo.argtypes = [w.HANDLE, c.POINTER(MemoryCounters), w.DWORD]
psapi.GetProcessMemoryInfo.restype = w.BOOL


def process_tree(root):
    snapshot = kernel.CreateToolhelp32Snapshot(2, 0)
    if snapshot == c.c_void_p(-1).value:
        raise c.WinError(c.get_last_error())
    parents = {}
    entry = ProcessEntry(size=c.sizeof(ProcessEntry))
    try:
        valid = kernel.Process32FirstW(snapshot, c.byref(entry))
        while valid:
            parents.setdefault(entry.parent, []).append(entry.pid)
            valid = kernel.Process32NextW(snapshot, c.byref(entry))
    finally:
        kernel.CloseHandle(snapshot)
    pending = [root]
    seen = set()
    while pending:
        pid = pending.pop()
        if pid not in seen:
            seen.add(pid)
            pending.extend(parents.get(pid, ()))
            yield pid


def resident_bytes(pid):
    handle = kernel.OpenProcess(0x1000, False, pid)  # PROCESS_QUERY_LIMITED_INFORMATION
    if not handle:
        return None
    try:
        counters = MemoryCounters(size=c.sizeof(MemoryCounters))
        if psapi.GetProcessMemoryInfo(handle, c.byref(counters), counters.size):
            return counters.rss
        return None
    finally:
        kernel.CloseHandle(handle)


root = int(sys.argv[1])
while True:
    values = [resident_bytes(pid) for pid in process_tree(root)]
    if values[0] is None:
        raise RuntimeError('Could not sample the browser process')
    print(sum(value for value in values if value is not None), values.count(None), flush=True)
    time.sleep(0.1)
