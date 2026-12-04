"""Render playable listening clips with Piper and FFmpeg."""

import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import subprocess

import onnxruntime
from piper import PiperVoice, SynthesisConfig
from piper.config import PiperConfig


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", type=Path)
    parser.add_argument("--resume", action="store_true", help="Reuse clips from the same transcript revision")
    parser.add_argument("--announcements", action="store_true", help="Render only the English cues for the Listening exam")
    args = parser.parse_args()
    model = args.model.resolve()
    project = Path(__file__).resolve().parents[1]
    source = """
          import { listeningAnnouncementText } from './content/listening-announcements.ts';
          const groups = Object.entries(listeningAnnouncementText).map(([file, text]) => ({ id: file.slice(0, -4), text }));
          console.log(JSON.stringify(groups));
        """ if args.announcements else """
          import { getListening } from './content/listening.ts';
          import { examCatalog } from './content/exams.ts';
          console.log(JSON.stringify(examCatalog.flatMap(({ id }) => getListening(id))));
        """
    groups_json = subprocess.check_output(
        ["node", "--import", "tsx", "--input-type=module", "-e", source], cwd=project, encoding="utf-8"
    )

    options = onnxruntime.SessionOptions()
    options.intra_op_num_threads = 2
    config = PiperConfig.from_dict(json.loads(Path(str(model) + ".json").read_text(encoding="utf-8")))
    session = onnxruntime.InferenceSession(str(model), sess_options=options, providers=["CPUExecutionProvider"])
    voice = PiperVoice(session=session, config=config)
    output = project / "public" / "audio"
    if args.announcements:
        output /= "announcements"
    output.mkdir(parents=True, exist_ok=True)
    voices = [72, 33, 16, 47, 5, 22]
    pause = bytes(int(config.sample_rate * .24) * 2)

    def render(index_group):
        index, group = index_group
        path = output / (group["id"] + ".mp3")
        if args.resume and path.is_file():
            return
        temp_path = path.with_suffix(".tmp.mp3")
        split_turns = args.announcements or "-p2-" in group["id"]
        lines = group["text"].splitlines() if split_turns else [group["text"].replace("\n", " ")]
        audio = []
        for turn, line in enumerate(line for line in lines if line.strip()):
            speaker = voices[0] if args.announcements else voices[(index + turn) % len(voices)]
            synthesis = SynthesisConfig(speaker_id=speaker, length_scale=1.04)
            audio.extend(chunk.audio_int16_bytes + pause for chunk in voice.synthesize(line, syn_config=synthesis))
        subprocess.run(
            ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "s16le", "-ar", str(config.sample_rate),
             "-ac", "1", "-i", "pipe:0", "-af", "atempo=0.70", "-c:a", "libmp3lame", "-b:a", "32k", str(temp_path)],
            input=b"".join(audio), check=True,
        )
        temp_path.replace(path)

    groups = json.loads(groups_json)
    with ThreadPoolExecutor(max_workers=4) as pool:
        for index, _ in enumerate(pool.map(render, enumerate(groups)), 1):
            if index % 30 == 0 or index == len(groups):
                print(f"Rendered {index}/{len(groups)} clips", flush=True)


if __name__ == "__main__":
    main()
