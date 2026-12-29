"""Windows CI only. Verify an independent FFmpeg client reads the installed filter."""
import ctypes
import mmap
import struct
import subprocess
import threading

import imageio_ffmpeg

tick = ctypes.windll.kernel32.GetTickCount64
tick.restype = ctypes.c_ulonglong
size = 1280 * 720 * 4
with mmap.mmap(-1, size + 8, tagname=r'Local\LensSync.RGBA.v1') as mapping:
    mapping[8:] = bytes([83, 83, 83, 255]) * (size // 4)
    stop = threading.Event()

    def update():
        while not stop.is_set():
            struct.pack_into('<Q', mapping, 0, tick())
            stop.wait(.03)

    writer = threading.Thread(target=update)
    writer.start()
    try:
        pixels = subprocess.check_output([
            imageio_ffmpeg.get_ffmpeg_exe(), '-nostdin', '-hide_banner',
            '-f', 'dshow', '-i', 'video=LensSync Virtual Camera', '-frames:v', '3',
            '-vf', 'scale=32:18', '-pix_fmt', 'bgr24', '-f', 'rawvideo', 'pipe:1'
        ], timeout=30)
        if len(pixels) != 3 * 32 * 18 * 3 or any(abs(p - 83) > 4 for p in pixels):
            raise RuntimeError('Unexpected frame size or color from FFmpeg')
        print('FFmpeg captured three matching frames through LensSync Virtual Camera')
    finally:
        stop.set()
        writer.join()
