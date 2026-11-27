"""AI o'qituvchi uchun o'zbekcha ovozli kliplarni yaratadi: frontend/public/lab-voice/*.mp3 + manifest.json.

Ishlatish (frontend papkasidan):  python scripts/gen-lab-voice.py
Talab: pip install edge-tts==7.3.1 (Microsoft neyron ovozi uz-UZ-MadinaNeural; internet kerak FAQAT yaratishda).
Faqat yangi yoki matni o'zgargan kliplar qayta yaratiladi. Ilova kliplarni oflayn ijro etadi.
Eslatma: edge-tts — Edge "Read aloud" xizmatining norasmiy mijozi. Tijoriy ishlab chiqarishda
xuddi shu ovozni rasmiy Azure Speech (uz-UZ-MadinaNeural) orqali qayta yaratish tavsiya etiladi.
"""
import asyncio, hashlib, json, os, subprocess, sys

import edge_tts

VOICE = os.environ.get('LAB_VOICE', 'uz-UZ-MadinaNeural')
RATE = os.environ.get('LAB_VOICE_RATE', '-4%')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public', 'lab-voice')


def lines():
    raw = subprocess.run(['node', os.path.join(ROOT, 'scripts', 'dump-voice-lines.mjs')], capture_output=True, text=True, encoding='utf-8', check=True).stdout
    return json.loads(raw)


async def main():
    os.makedirs(OUT, exist_ok=True)
    man_path = os.path.join(OUT, 'manifest.json')
    old = {}
    meta_path = os.path.join(OUT, '.meta.json')
    if os.path.exists(meta_path):
        old = json.load(open(meta_path, encoding='utf-8'))
    data = lines()
    manifest, meta, made = {}, {}, 0
    sem = asyncio.Semaphore(4)

    async def one(key, text):
        nonlocal made
        h = hashlib.sha1(f'{VOICE}|{RATE}|{text}'.encode()).hexdigest()[:10]
        fname = f'{key}.mp3'
        path = os.path.join(OUT, fname)
        if old.get(key) != h or not os.path.exists(path) or os.path.getsize(path) == 0:
            async with sem:
                for attempt in range(3):
                    try:
                        await edge_tts.Communicate(text, VOICE, rate=RATE).save(path)
                        break
                    except Exception as e:  # tarmoq uzilishi — qayta urinish
                        if attempt == 2:
                            print('FAIL', key, e, file=sys.stderr)
                            return
                        await asyncio.sleep(1.5)
            made += 1
        manifest[key] = fname
        meta[key] = h

    await asyncio.gather(*(one(k, t) for k, t in data.items()))
    # eskirgan kliplarni o'chirish
    for f in os.listdir(OUT):
        if f.endswith('.mp3') and f[:-4] not in data:
            os.remove(os.path.join(OUT, f))
    json.dump(dict(sorted(manifest.items())), open(man_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    json.dump(meta, open(meta_path, 'w', encoding='utf-8'))
    print(f'{len(manifest)} ta klip ({made} ta yangi) -> {OUT}')


if __name__ == '__main__':
    asyncio.run(main())
