"""Pitch-preserving tempo for the Japanese body of a recorded answer."""
from fractions import Fraction

import av
import numpy as np


BODY_TEMPO = 1.12


def brisk_narration(samples, rate):
    """Time-compress mono/stereo PCM together so pitch and stereo cues survive."""
    layout = "mono" if samples.shape[0] == 1 else "stereo"
    # Flush the overlap-add window beyond the last consonant before trimming.
    padded = np.pad(samples, ((0, 0), (0, round(.08 * rate))))
    frame = av.AudioFrame.from_ndarray(np.ascontiguousarray(padded, dtype=np.float32),
                                       format="fltp", layout=layout)
    frame.sample_rate = rate
    graph = av.filter.Graph()
    source = graph.add_abuffer(sample_rate=rate, format="fltp", layout=layout, time_base=Fraction(1, rate))
    sink = graph.add("abuffersink")
    graph.link_nodes(source, graph.add("atempo", str(BODY_TEMPO)), graph.add("aformat", "sample_fmts=fltp"), sink)
    graph.configure()
    source.push(frame)
    source.push(None)
    chunks = []
    while True:
        try:
            chunks.append(sink.pull().to_ndarray())
        except av.error.EOFError:
            break
    return np.concatenate(chunks, axis=1)[:, :round(samples.shape[1] / BODY_TEMPO)]
