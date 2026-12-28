"""Convert a public-domain or CC0 speech clip to mono WAV with system libsndfile for analysis."""

import ctypes
import sys
import wave

library = ctypes.CDLL("libsndfile.so.1")
library.sf_open.restype = ctypes.c_void_p
library.sf_readf_short.restype = ctypes.c_int64
info = (ctypes.c_int64 * 4)()
stream = ctypes.c_void_p(library.sf_open(sys.argv[1].encode(), 16, info))
if not stream:
    raise ValueError("Cannot open clip")
rate, channels = ctypes.cast(info, ctypes.POINTER(ctypes.c_int))[2:4]
try:
    if channels not in (1, 2) or not 0 < info[0] <= rate * 90:
        raise ValueError("Expected a short mono or stereo recording")
    values = (ctypes.c_short * (channels * info[0]))()
    count = library.sf_readf_short(stream, values, ctypes.c_int64(info[0]))
    # MP3 frame counts can be estimates. Write only the decoded frames.
    if count <= 0:
        raise ValueError("Incomplete clip")
    if channels == 2:
        mono = (ctypes.c_short * count)()
        for frame in range(count):
            mono[frame] = (values[frame * 2] + values[frame * 2 + 1]) // 2
        values = mono
    with wave.open(sys.argv[2], "wb") as output:
        output.setparams((1, 2, rate, count, "NONE", ""))
        output.writeframes(bytes(values)[: 2 * count])
finally:
    library.sf_close(stream)
