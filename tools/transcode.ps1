# 用 Windows 自带的转码组件（Media Foundation）压缩影音，不需要另外装软件。由 tools/build_av.py 调用。
# 参数：一个 JSON 文件，内容是 [{ "in": 源文件, "out": 目标文件, "kind": "mp4" | "mp3", "v": 视频码率, "a": 音频码率, "w": 宽, "h": 高 }, …]，路径都写绝对路径
param([Parameter(Mandatory = $true)][string]$Jobs)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Storage.StorageFolder, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Media.Transcoding.MediaTranscoder, Windows.Media.Transcoding, ContentType = WindowsRuntime]
$null = [Windows.Media.MediaProperties.MediaEncodingProfile, Windows.Media.MediaProperties, ContentType = WindowsRuntime]
$ext = [System.WindowsRuntimeSystemExtensions].GetMethods()
$asOp = ($ext | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
$asAct = ($ext | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncActionWithProgress`1' })[0]
function Wait-Op($op, [Type]$type) { $t = $asOp.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(-1) | Out-Null; $t.Result }
$list = Get-Content -Raw -Encoding UTF8 $Jobs | ConvertFrom-Json
foreach ($j in $list) {
  $src = Wait-Op ([Windows.Storage.StorageFile]::GetFileFromPathAsync($j.in)) ([Windows.Storage.StorageFile])
  $dir = Wait-Op ([Windows.Storage.StorageFolder]::GetFolderFromPathAsync((Split-Path $j.out))) ([Windows.Storage.StorageFolder])
  $dst = Wait-Op ($dir.CreateFileAsync((Split-Path $j.out -Leaf), [Windows.Storage.CreationCollisionOption]::ReplaceExisting)) ([Windows.Storage.StorageFile])
  if ($j.kind -eq 'mp3') {
    $p = [Windows.Media.MediaProperties.MediaEncodingProfile]::CreateMp3([Windows.Media.MediaProperties.AudioEncodingQuality]::High)
    $p.Audio = [Windows.Media.MediaProperties.AudioEncodingProperties]::CreateMp3(48000, [uint32]$j.ch, [uint32]$j.a)
  } else {
    $p = [Windows.Media.MediaProperties.MediaEncodingProfile]::CreateMp4([Windows.Media.MediaProperties.VideoEncodingQuality]::HD1080p)
    $p.Video.Width = [uint32]$j.w; $p.Video.Height = [uint32]$j.h; $p.Video.Bitrate = [uint32]$j.v
    $p.Video.FrameRate.Numerator = 24; $p.Video.FrameRate.Denominator = 1
    $p.Audio.Bitrate = [uint32]$j.a; $p.Audio.SampleRate = 48000
  }
  $m = New-Object Windows.Media.Transcoding.MediaTranscoder
  $m.HardwareAccelerationEnabled = $false
  try { $m.VideoProcessingAlgorithm = [Windows.Media.Transcoding.MediaVideoProcessingAlgorithm]::MrfCrf444 } catch { }
  $r = Wait-Op ($m.PrepareFileTranscodeAsync($src, $dst, $p)) ([Windows.Media.Transcoding.PrepareTranscodeResult])
  if (-not $r.CanTranscode) { throw "cannot transcode: $($j.in) $($r.FailureReason)" }
  $t = $asAct.MakeGenericMethod([double]).Invoke($null, @($r.TranscodeAsync())); $t.Wait(-1) | Out-Null
  Write-Output ("{0} {1}" -f (Get-Item $j.out).Length, (Split-Path $j.out -Leaf))
}
