# Local only. Pixels arrive over stdin and are never written to the project.
param([string]$Pages='')
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.Streams.InMemoryRandomAccessStream,Windows.Storage.Streams,ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
$null = [Windows.Globalization.Language,Windows.Globalization,ContentType=WindowsRuntime]
$method = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.IsGenericMethodDefinition -and $_.GetParameters().Count -eq 1 -and
  $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
} | Select-Object -First 1
function Wait-OcrOperation ($operation, [Type]$type) {
  $task = $method.MakeGenericMethod($type).Invoke($null, @($operation))
  return $task.GetAwaiter().GetResult()
}
function Read-PixelText($mem) {
  $decoder = Wait-OcrOperation ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($mem)) ([Windows.Graphics.Imaging.BitmapDecoder])
  if ($decoder.PixelWidth * [double]$decoder.PixelHeight -gt 40000000) { throw 'Image too large' }
  $scale = [Math]::Min(1.0,1800.0/[Math]::Max($decoder.PixelWidth,$decoder.PixelHeight))
  $tf = [Windows.Graphics.Imaging.BitmapTransform]::new()
  $tf.ScaledWidth = [Math]::Max(1.0,[Math]::Round($decoder.PixelWidth*$scale))
  $tf.ScaledHeight = [Math]::Max(1.0,[Math]::Round($decoder.PixelHeight*$scale))
  $bmp = Wait-OcrOperation ($decoder.GetSoftwareBitmapAsync(
    [Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8,
    [Windows.Graphics.Imaging.BitmapAlphaMode]::Premultiplied,$tf,
    [Windows.Graphics.Imaging.ExifOrientationMode]::RespectExifOrientation,
    [Windows.Graphics.Imaging.ColorManagementMode]::DoNotColorManage)) ([Windows.Graphics.Imaging.SoftwareBitmap])
  try {
    $langs = [Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages
    $used = @{}
    foreach ($lang in $langs) {
      $key = $lang.LanguageTag.Split('-')[0]
      if ($key -notin @('zh','en') -or $used.ContainsKey($key)) {continue}
      $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($lang)
      if (!$engine) {continue}
      $used[$key]=$true
      $result = Wait-OcrOperation ($engine.RecognizeAsync($bmp)) ([Windows.Media.Ocr.OcrResult])
      foreach ($line in $result.Lines) { Write-Output $line.Text }
    }
    if (!$used.Count) { throw 'No supported OCR language installed' }
  } finally { $bmp.Dispose() }
}
$mem = [Windows.Storage.Streams.InMemoryRandomAccessStream]::new()
$stream = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForWrite($mem)
try {
  [Console]::OpenStandardInput().CopyTo($stream)
  $stream.Flush()
  $mem.Seek(0)
  if (!$Pages) {
    foreach ($line in (Read-PixelText $mem)) { [Console]::WriteLine($line) }
    return
  }
  $null=[Windows.Data.Pdf.PdfDocument,Windows.Data.Pdf,ContentType=WindowsRuntime]
  $null=[Windows.Data.Pdf.PdfPageRenderOptions,Windows.Data.Pdf,ContentType=WindowsRuntime]
  $asAction=[System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and !$_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and
      $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction'
  } | Select-Object -First 1
  $pdf=Wait-OcrOperation ([Windows.Data.Pdf.PdfDocument]::LoadFromStreamAsync($mem)) ([Windows.Data.Pdf.PdfDocument])
  foreach ($number in $Pages.Split(',')) {
    $index=[int]$number-1
    if ($index -lt 0 -or $index -ge $pdf.PageCount) {continue}
    $page=$pdf.GetPage($index)
    $pixels=[Windows.Storage.Streams.InMemoryRandomAccessStream]::new()
    try {
      $options=[Windows.Data.Pdf.PdfPageRenderOptions]::new()
      $scale=1800/[Math]::Max([double]$page.Size.Width,[double]$page.Size.Height)
      $options.DestinationWidth=[Math]::Max(1,[int]($page.Size.Width*$scale))
      $options.DestinationHeight=[Math]::Max(1,[int]($page.Size.Height*$scale))
      $op=$page.RenderToStreamAsync($pixels,$options)
      $null=$asAction.Invoke($null,@($op)).GetAwaiter().GetResult()
      $pixels.Seek(0)
      $lines=Read-PixelText $pixels
      [Console]::WriteLine((@{page=$index+1;text=($lines -join [Environment]::NewLine)}|ConvertTo-Json -Compress))
    } catch {
      [Console]::WriteLine((@{page=$index+1;text=''}|ConvertTo-Json -Compress))
    } finally { $page.Dispose();$pixels.Dispose() }
  }
} finally { $stream.Dispose(); $mem.Dispose() }
