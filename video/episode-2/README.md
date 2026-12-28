# Episode 2 build

    pip install bpy piper-tts numpy pillow
    python stills.py out/            # character line-up
    python film.py frames/           # 720 frames; re-run to resume
    python post.py frames/ en_US-ryan-high.onnx LuckiestGuy.ttf episode2.mp4

Narrator voice: rhasspy/piper-voices (en_US ryan high). Caption font: Luckiest Guy.
