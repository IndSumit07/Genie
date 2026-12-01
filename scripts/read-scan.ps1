param([Parameter(Mandatory)][string]$SourceFile, [Parameter(Mandatory)][string]$OutputFile)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]
$null = [Windows.Data.Pdf.PdfDocument,Windows.Data.Pdf,ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.SoftwareBitmap,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrResult,Windows.Foundation,ContentType=WindowsRuntime]
$null = [Windows.Storage.Streams.InMemoryRandomAccessStream,Windows.Storage.Streams,ContentType=WindowsRuntime]
$null = [Windows.Data.Pdf.PdfPageRenderOptions,Windows.Data.Pdf,ContentType=WindowsRuntime]
$methods = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 }
$generic = $methods | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' }
$action = $methods | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' }
function Resolve-Operation($operation, [Type]$type) {
  $task = $generic.MakeGenericMethod($type).Invoke($null, @($operation))
  return $task.GetAwaiter().GetResult()
}
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if (!$engine) { throw 'Install a Windows OCR language pack for your profile language.' }
$file = Resolve-Operation ([Windows.Storage.StorageFile]::GetFileFromPathAsync($SourceFile)) ([Windows.Storage.StorageFile])
$pdf = Resolve-Operation ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($file)) ([Windows.Data.Pdf.PdfDocument])
$writer = [IO.StreamWriter]::new($OutputFile, $false, [Text.UTF8Encoding]::new($false))
$foundText = $false
try {
  for ($i = 0; $i -lt $pdf.PageCount; $i++) {
    $page = $pdf.GetPage($i)
    $stream = [Windows.Storage.Streams.InMemoryRandomAccessStream]::new()
    $bitmap = $null
    try {
      $options = [Windows.Data.Pdf.PdfPageRenderOptions]::new()
      $longest = [Math]::Max($page.Size.Width, $page.Size.Height)
      $scale = [Math]::Min(2.5, [Math]::Min(3000, [Windows.Media.Ocr.OcrEngine]::MaxImageDimension) / $longest)
      $options.DestinationWidth = [Math]::Max(1,[Math]::Floor($page.Size.Width * $scale))
      $task = $action.Invoke($null, @($page.RenderToStreamAsync($stream,$options)))
      $null = $task.GetAwaiter().GetResult()
      $stream.Seek(0)
      $decoder = Resolve-Operation ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
      $bitmap = Resolve-Operation ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
      $result = Resolve-Operation ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
      foreach ($line in $result.Lines) { $writer.WriteLine($line.Text); $foundText = $true }
      if ($i + 1 -lt $pdf.PageCount) { $writer.WriteLine() }
    } finally { if ($bitmap) { $bitmap.Dispose() }; $stream.Dispose(); $page.Dispose() }
  }
} finally { $writer.Dispose() }
if (!$foundText) { throw 'Windows OCR found no readable text on these pages.' }
