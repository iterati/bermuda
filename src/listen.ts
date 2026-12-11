// Where the music comes in: a microphone or line in (an audio interface, a mixer's record out), this computer's
// own sound (shared as a screen or tab with its audio, which Chrome and Edge allow on Windows), or a music file
// played here. Each feeds an analyser that the picture reads every frame (audio.ts hears it).

export type Source = { kind: 'device'; deviceId?: string } | { kind: 'computer' } | { kind: 'file'; file: File }
export type Input = {
  label: string
  analyser: AnalyserNode
  bins: Uint8Array<ArrayBuffer>
  binHz: number
  stop: () => void
}

// the browser's own clean-up is for voices: music wants none of it
const RAW = { echoCancellation: false, noiseSuppression: false, autoGainControl: false }

export const CAN_LISTEN = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia
// only Chrome and Edge (Chromium) share a screen's sound: Firefox and Safari share the picture alone
export const CAN_HEAR_COMPUTER =
  typeof navigator !== 'undefined' &&
  !!navigator.mediaDevices?.getDisplayMedia &&
  !!(navigator as { userAgentData?: { brands: { brand: string }[] } }).userAgentData?.brands.some(
    (b) => b.brand === 'Chromium',
  )

// The audio inputs this browser lets the page name (their names come once it has let it listen).
export async function audioInputs(): Promise<{ id: string; name: string }[]> {
  const all = await navigator.mediaDevices.enumerateDevices()
  return all
    .filter((d) => d.kind === 'audioinput' && d.deviceId)
    .map((d, i) => ({ id: d.deviceId, name: d.label || `input ${i + 1}` }))
}

// Start listening; onEnd is called if the source ends by itself (sharing stopped, a device unplugged).
export async function listen(source: Source, onEnd: () => void): Promise<Input> {
  const ctx = new AudioContext()
  await ctx.resume()
  const analyser = ctx.createAnalyser()
  analyser.fftSize = 2048
  analyser.smoothingTimeConstant = 0.35
  analyser.minDecibels = -90
  analyser.maxDecibels = -15
  // an analyser left unconnected is not always run: it goes on to the speakers silenced
  const mute = ctx.createGain()
  mute.gain.value = 0
  analyser.connect(mute).connect(ctx.destination)
  let stream: MediaStream | undefined
  let audio: HTMLAudioElement | undefined
  let label: string
  try {
    if (source.kind === 'file') {
      audio = new Audio(URL.createObjectURL(source.file))
      audio.loop = true
      const node = ctx.createMediaElementSource(audio)
      node.connect(analyser)
      node.connect(ctx.destination) // a file is heard here, as it is seen
      await audio.play()
      label = source.file.name
    } else {
      stream =
        source.kind === 'device'
          ? await navigator.mediaDevices.getUserMedia({
              audio: source.deviceId ? { ...RAW, deviceId: { exact: source.deviceId } } : RAW,
            })
          : // the picker opens on Entire screen, the one place Chrome offers the system's sound (its switch at
            // the picker's foot); a window shares none, a tab only its own
            await navigator.mediaDevices.getDisplayMedia({
              video: { displaySurface: 'monitor' },
              audio: true,
              systemAudio: 'include',
              windowAudio: 'system',
              monitorTypeSurfaces: 'include',
              selfBrowserSurface: 'exclude',
              preferCurrentTab: false,
            } as DisplayMediaStreamOptions)
      const track = stream.getAudioTracks()[0]
      if (!track)
        throw new Error(
          "no sound came with what you shared. Try again, pick 'Entire screen', click the screen, and switch on " +
            "'Also share system audio' at the bottom of the box before Share. (A window never brings its sound; " +
            "music in a browser tab can be shared as that tab with 'Also share tab audio' on.)",
        )
      track.addEventListener('ended', onEnd)
      // the picture shared alongside is not wanted, but stopping it can stop the sound with it in some browsers
      ctx.createMediaStreamSource(stream).connect(analyser)
      label = source.kind === 'computer' ? "this computer's sound" : track.label || 'microphone'
    }
  } catch (err) {
    stream?.getTracks().forEach((t) => t.stop())
    audio?.pause()
    ctx.close()
    throw err
  }
  return {
    label,
    analyser,
    bins: new Uint8Array(analyser.frequencyBinCount),
    binHz: ctx.sampleRate / analyser.fftSize,
    stop: () => {
      stream?.getTracks().forEach((t) => t.stop())
      if (audio) {
        audio.pause()
        URL.revokeObjectURL(audio.src)
      }
      ctx.close()
    },
  }
}
