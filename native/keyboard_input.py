"""Windows keyboard-only SAN entry for the actively focused Firefox game input.

There is deliberately NO mouse movement, no clipboard access, no window
activation, and no arbitrary text supplied by websites. Calling code must
validate a SAN string against the currently pending chess-engine move.
"""
from __future__ import annotations

import ctypes
from ctypes import wintypes
import os
import re
import sys

SAN_RE = re.compile(r'^(?:O-O(?:-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?)[+#]?$')
KEYEVENTF_KEYUP = 0x0002
KEYEVENTF_UNICODE = 0x0004
VK_RETURN = 0x0D
PROCESS_QUERY_LIMITED_INFORMATION = 0x1000


def validate_san(san: str) -> bool:
    return isinstance(san, str) and len(san) <= 18 and bool(SAN_RE.fullmatch(san)) and not bool(re.fullmatch(r'[a-h][1-8][a-h][1-8][qrbn]?', san))


def windows_foreground_program():
    """Return foreground executable basename (or None), without focusing it."""
    if sys.platform != 'win32':
        return None
    user32 = ctypes.WinDLL('user32', use_last_error=True)
    kernel32 = ctypes.WinDLL('kernel32', use_last_error=True)
    user32.GetForegroundWindow.restype = wintypes.HWND
    user32.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
    user32.GetWindowThreadProcessId.restype = wintypes.DWORD
    kernel32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
    kernel32.OpenProcess.restype = wintypes.HANDLE
    kernel32.QueryFullProcessImageNameW.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)]
    kernel32.QueryFullProcessImageNameW.restype = wintypes.BOOL
    kernel32.CloseHandle.argtypes = [wintypes.HANDLE]
    hwnd = user32.GetForegroundWindow()
    if not hwnd:
        return None
    pid = wintypes.DWORD()
    if not user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid)):
        return None
    h = kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid.value)
    if not h:
        return None
    try:
        buf = ctypes.create_unicode_buffer(32768)
        length = wintypes.DWORD(len(buf))
        if not kernel32.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(length)):
            return None
        return os.path.basename(buf.value).lower()
    finally:
        kernel32.CloseHandle(h)


def _win_send_input(san: str):
    """Type SAN using physical-style Unicode keys followed by VK_RETURN.

    Works with normal Firefox input events and the site's normal keyboard
    handler. No mouse/clipboard calls are made. This may be blocked by UIPI.
    """
    if sys.platform != 'win32':
        raise OSError('Trusted keyboard entry requires Windows.')
    user32 = ctypes.WinDLL('user32', use_last_error=True)
    user32.GetForegroundWindow.restype = wintypes.HWND
    start_window = user32.GetForegroundWindow()
    if not start_window or windows_foreground_program() != 'firefox.exe':
        raise OSError('Firefox lost focus before typing.')
    ULONG_PTR = wintypes.WPARAM

    class KEYBDINPUT(ctypes.Structure):
        _fields_ = [('wVk', wintypes.WORD), ('wScan', wintypes.WORD),
                    ('dwFlags', wintypes.DWORD), ('time', wintypes.DWORD),
                    ('dwExtraInfo', ULONG_PTR)]
    class MOUSEINPUT(ctypes.Structure):
        _fields_ = [('dx', wintypes.LONG), ('dy', wintypes.LONG),
                    ('mouseData', wintypes.DWORD), ('dwFlags', wintypes.DWORD),
                    ('time', wintypes.DWORD), ('dwExtraInfo', ULONG_PTR)]
    class HARDWAREINPUT(ctypes.Structure):
        _fields_ = [('uMsg', wintypes.DWORD), ('wParamL', wintypes.WORD), ('wParamH', wintypes.WORD)]
    class INPUT_UNION(ctypes.Union):
        _fields_ = [('ki', KEYBDINPUT), ('mi', MOUSEINPUT), ('hi', HARDWAREINPUT)]
    class INPUT(ctypes.Structure):
        _fields_ = [('type', wintypes.DWORD), ('u', INPUT_UNION)]

    inputs = []
    def key(vk, scan, flags):
        record = INPUT()
        record.type = 1  # INPUT_KEYBOARD; no mouse events
        record.u.ki = KEYBDINPUT(vk, scan, flags, 0, 0)
        inputs.append(record)
    for char in san:
        key(0, ord(char), KEYEVENTF_UNICODE)
        key(0, ord(char), KEYEVENTF_UNICODE | KEYEVENTF_KEYUP)
    key(VK_RETURN, 0, 0)
    key(VK_RETURN, 0, KEYEVENTF_KEYUP)
    user32.SendInput.argtypes = [wintypes.UINT, ctypes.POINTER(INPUT), ctypes.c_int]
    user32.SendInput.restype = wintypes.UINT
    batch = (INPUT * len(inputs))(*inputs)
    user32.GetAsyncKeyState.argtypes = [ctypes.c_int]
    user32.GetAsyncKeyState.restype = ctypes.c_short
    if any(user32.GetAsyncKeyState(k) & 0x8000 for k in (0x10,0x11,0x12,0x5B,0x5C)):
        raise OSError('A modifier key is down. No keys sent.')
    if user32.GetForegroundWindow() != start_window:
        raise OSError('The foreground window changed. No keys sent.')
    count = user32.SendInput(len(inputs), batch, ctypes.sizeof(INPUT))
    if count != len(inputs):
        raise OSError('Windows only sent %d of %d keyboard events (error %d).' %
                      (count, len(inputs), ctypes.get_last_error()))


def type_engine_san(san: str, *, foreground=None, sender=None) -> dict:
    """Send only engine-validated SAN to the focused Firefox input.

    `foreground` and `sender` can be replaced in tests to avoid native input.
    """
    if not validate_san(san):
        return {'ok': False, 'reason': 'Rejected invalid SAN notation.'}
    foreground = foreground or windows_foreground_program
    sender = sender or _win_send_input
    if foreground() != 'firefox.exe':
        return {'ok': False, 'reason': 'Firefox is not the foreground application; no keys sent.'}
    try:
        sender(san)
    except Exception as exc:
        return {'ok': False, 'reason': 'Windows keyboard delivery failed: '+str(exc)[:120]}
    return {'ok': True, 'reason': 'Sent SAN '+san+' and Enter using Windows keyboard input; awaiting board confirmation.'}