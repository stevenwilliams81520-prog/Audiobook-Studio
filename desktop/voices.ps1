# Audiobook Studio voice service for Windows.
# Reads one request per line (base64 UTF-8 JSON) and answers "OK <base64>" or "ERR <message>".
#   {"op":"voices"}                                   -> JSON list of voices
#   {"op":"synth","text":..,"voice":..,"rate":..,"out":"C:\...\x.wav"}  -> writes a WAV file
# Uses the modern Windows voices (Windows.Media.SpeechSynthesis, the ones in Settings > Speech)
# and also the older desktop voices (System.Speech), so every installed voice is offered.

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
[Console]::InputEncoding = [System.Text.Encoding]::UTF8

$script:winrt = $false
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  [Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime] | Out-Null
  [Windows.Media.SpeechSynthesis.SpeechSynthesisStream, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime] | Out-Null
  [Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime] | Out-Null
  $script:asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
      $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
  $script:winrt = $true
} catch { $script:winrt = $false }

$script:sapi = $false
try { Add-Type -AssemblyName System.Speech; $script:sapi = $true } catch { $script:sapi = $false }

function Await($op, [Type]$resultType) {
  $task = $script:asTaskGeneric.MakeGenericMethod($resultType).Invoke($null, @($op))
  $task.Wait(-1) | Out-Null
  return $task.Result
}

function Get-Voices {
  $list = New-Object System.Collections.ArrayList
  $seen = @{}
  if ($script:winrt) {
    try {
      foreach ($v in [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices) {
        $key = ($v.DisplayName -replace '\s+Desktop$', '').ToLower()
        if (-not $seen.ContainsKey($key)) {
          $seen[$key] = 1
          [void]$list.Add([pscustomobject]@{ id = 'winrt:' + $v.Id; name = $v.DisplayName; language = $v.Language; gender = [string]$v.Gender })
        }
      }
    } catch {}
  }
  if ($script:sapi) {
    try {
      $ss = New-Object System.Speech.Synthesis.SpeechSynthesizer
      foreach ($iv in $ss.GetInstalledVoices()) {
        if (-not $iv.Enabled) { continue }
        $vi = $iv.VoiceInfo
        $key = ($vi.Name -replace '\s+Desktop$', '').ToLower()
        if (-not $seen.ContainsKey($key)) {
          $seen[$key] = 1
          [void]$list.Add([pscustomobject]@{ id = 'sapi:' + $vi.Name; name = $vi.Name; language = $vi.Culture.Name; gender = [string]$vi.Gender })
        }
      }
      $ss.Dispose()
    } catch {}
  }
  return (ConvertTo-Json -InputObject @($list.ToArray()) -Compress)
}

function Save-WinRT([string]$text, [string]$id, [double]$rate, [string]$out) {
  $s = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
  try {
    $v = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object { $_.Id -eq $id } | Select-Object -First 1
    if ($v) { $s.Voice = $v }
    try { $s.Options.SpeakingRate = [Math]::Max(0.5, [Math]::Min(6.0, $rate)) } catch {}
    $stream = Await ($s.SynthesizeTextToStreamAsync($text)) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
    $size = [uint32]$stream.Size
    $reader = New-Object Windows.Storage.Streams.DataReader($stream.GetInputStreamAt(0))
    [void](Await ($reader.LoadAsync($size)) ([uint32]))
    $bytes = New-Object byte[] $size
    $reader.ReadBytes($bytes)
    [System.IO.File]::WriteAllBytes($out, $bytes)
    $reader.Dispose(); $stream.Dispose()
  } finally { $s.Dispose() }
}

function Save-SAPI([string]$text, [string]$name, [double]$rate, [string]$out) {
  $s = New-Object System.Speech.Synthesis.SpeechSynthesizer
  try {
    if ($name) { try { $s.SelectVoice($name) } catch {} }
    $s.Rate = [int][Math]::Max(-10, [Math]::Min(10, [Math]::Round(($rate - 1) * 8)))
    $fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(22050, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
    $s.SetOutputToWaveFile($out, $fmt)
    $s.Speak($text)
    $s.SetOutputToNull()
  } finally { $s.Dispose() }
}

function Save-Speech($req) {
  $voice = [string]$req.voice
  $rate = 1.0
  if ($req.rate) { $rate = [double]$req.rate }
  if ($voice.StartsWith('winrt:') -and $script:winrt) { Save-WinRT $req.text $voice.Substring(6) $rate $req.out; return }
  if ($voice.StartsWith('sapi:') -and $script:sapi) { Save-SAPI $req.text $voice.Substring(5) $rate $req.out; return }
  if ($script:winrt) { Save-WinRT $req.text '' $rate $req.out; return }
  if ($script:sapi) { Save-SAPI $req.text $voice $rate $req.out; return }
  throw 'No Windows voices are available on this PC.'
}

[Console]::Out.WriteLine('READY')
[Console]::Out.Flush()
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  if ($line.Trim() -eq '') { continue }
  try {
    $req = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($line.Trim())) | ConvertFrom-Json
    $result = ''
    if ($req.op -eq 'voices') { $result = Get-Voices }
    elseif ($req.op -eq 'synth') { Save-Speech $req; $result = 'done' }
    else { throw ('Unknown request: ' + $req.op) }
    [Console]::Out.WriteLine('OK ' + [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes([string]$result)))
  } catch {
    [Console]::Out.WriteLine('ERR ' + ($_.Exception.Message -replace "[\r\n]+", ' '))
  }
  [Console]::Out.Flush()
}
