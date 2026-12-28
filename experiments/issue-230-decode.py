"""Convert a CC0 Common Voice MP3 to mono WAV with system libsndfile for analysis."""

import ctypes
import sys
import wave

library = ctypes.CDLL("libsndfile.so.1")
library.sf_open.restype = ctypes.c_void_p
library.sf_read_short.restype = ctypes.c_int64
info = (ctypes.c_int64 * 4)()
stream = ctypes.c_void_p(library.sf_open(sys.argv[1].encode(), 16, info))
if not stream:
    raise ValueError("Cannot open clip")
rate, channels = ctypes.cast(info, ctypes.POINTER(ctypes.c_int))[2:4]
try:
    if channels != 1 or not 0 < info[0] <= rate * 30:
        raise ValueError("Expected a short mono recording")
    values = (ctypes.c_short * info[0])()
    count = library.sf_read_short(stream, values, ctypes.c_int64(info[0]))
    if count <= 0:
        raise ValueError("Incomplete clip")
    with wave.open(sys.argv[2], "wb") as output:
        output.setparams((channels, 2, rate, count, "NONE", ""))
        output.writeframes(bytes(values)[: 2 * count])
finally:
    library.sf_close(stream)
