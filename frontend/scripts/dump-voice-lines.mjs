// AI o'qituvchi gaplarini JSON qilib chiqaradi (gen-lab-voice.py ishlatadi).
import { allVoiceLines } from '../src/lab/engine/voiceLines.js'
process.stdout.write(JSON.stringify(allVoiceLines()))
