# Builds a single self-contained HTML file (dist/table-book.html) from index.html:
# inlines css/styles.css and every <script src="js/..."> in order.
# Usage:  powershell -ExecutionPolicy Bypass -File build.ps1
$root = $PSScriptRoot
$utf8 = New-Object System.Text.UTF8Encoding($false)
$html = [IO.File]::ReadAllText((Join-Path $root 'index.html'), $utf8)

$css = [IO.File]::ReadAllText((Join-Path $root 'css\styles.css'), $utf8)
$html = $html.Replace('<link rel="stylesheet" href="css/styles.css">', "<style>`n$css`n</style>")

$html = [regex]::Replace($html, '<script src="(js/[^"]+)"></script>', {
  param($m)
  $js = [IO.File]::ReadAllText((Join-Path $root $m.Groups[1].Value), $utf8)
  # A literal "</script" inside code would end the inline block early
  $js = $js -replace '</script', '<\/script'
  "<script>/* $($m.Groups[1].Value) */`n$js`n</script>"
})

$out = Join-Path $root 'dist'
New-Item -ItemType Directory -Force $out | Out-Null
$file = Join-Path $out 'table-book.html'
[IO.File]::WriteAllText($file, $html, $utf8)
Write-Host "Built $file ($([math]::Round((Get-Item $file).Length / 1KB)) KB)"
