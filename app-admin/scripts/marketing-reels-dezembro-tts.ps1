# Narração dos Reels de dezembro com a voz masculina pt-BR do Windows (Microsoft Daniel), sem internet.
# Lê um JSON UTF-8 [{ "text": "...", "out": "caminho.wav" }] e grava um WAV por fala.
param([Parameter(Mandatory)][string]$Json)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime]

$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
} | Select-Object -First 1

$synth = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
$voice = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object { $_.DisplayName -like '*Daniel*' } | Select-Object -First 1
if (-not $voice) { throw 'Voz "Microsoft Daniel" (pt-BR) não instalada no Windows.' }
$synth.Voice = $voice

foreach ($item in (Get-Content -Raw -Encoding UTF8 $Json | ConvertFrom-Json)) {
  $op = $synth.SynthesizeTextToStreamAsync($item.text)
  $task = $asTask.MakeGenericMethod([Windows.Media.SpeechSynthesis.SpeechSynthesisStream]).Invoke($null, @($op))
  $task.Wait()
  $source = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($task.Result)
  $file = [System.IO.File]::Create($item.out)
  $source.CopyTo($file)
  $file.Close()
}
