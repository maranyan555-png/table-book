# Minimal static file server for Table-Book (no installation required).
# Usage:  powershell -ExecutionPolicy Bypass -File serve.ps1 [-Port 8080]
param([int]$Port = 8080)

$root = $PSScriptRoot
$mime = @{
  '.html' = 'text/html; charset=utf-8'; '.css' = 'text/css; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'
  '.json' = 'application/json'; '.svg' = 'image/svg+xml'; '.png' = 'image/png'; '.jpg' = 'image/jpeg'; '.ico' = 'image/x-icon'
}
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
$listener.Start()
Write-Host "Table-Book: http://localhost:$Port/  (Ctrl+C to stop)"

try {
  while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $res = $ctx.Response
    try {
      $rel = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath.TrimStart('/'))
      # /admin/ -> /admin, so the page's relative css/js paths keep resolving from the site root
      if ($rel -eq 'admin/') { $res.Redirect('/admin'); $res.Close(); continue }
      # /admin opens the site; the app then shows the admin panel
      if ($rel -eq '' -or $rel -eq 'admin') { $rel = 'index.html' }
      $file = [IO.Path]::GetFullPath((Join-Path $root $rel))
      $ext = [IO.Path]::GetExtension($file).ToLower()
      if ($file.StartsWith($root) -and (Test-Path $file -PathType Leaf) -and $mime.ContainsKey($ext) -and $rel -notmatch '(^|/)_legacy/') {
        $bytes = [IO.File]::ReadAllBytes($file)
        $res.ContentType = $mime[$ext]
        $res.Headers.Add('Cache-Control', 'no-cache')
        $res.Headers.Add('X-Content-Type-Options', 'nosniff')
        $res.OutputStream.Write($bytes, 0, $bytes.Length)
      } else {
        $res.StatusCode = 404
      }
    } catch { $res.StatusCode = 500 }
    $res.Close()
  }
} finally { $listener.Stop() }
