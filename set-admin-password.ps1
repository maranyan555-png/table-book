# Sets the admin login and password: stores the login and a PBKDF2-SHA256 hash of the password
# (never the password itself) in js/config.js, then rebuilds dist/table-book.html.
# Running it again changes them and signs out the current admin.
# Usage:  powershell -ExecutionPolicy Bypass -File set-admin-password.ps1
#         (asks for login and password; -Login / -Password skip the questions)
param([string]$Login, [string]$Password)
$root = $PSScriptRoot
$utf8 = New-Object System.Text.UTF8Encoding($false)

function Read-Plain($prompt) {
  $s = Read-Host -Prompt $prompt -AsSecureString
  $p = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
  try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p) }
}

if (-not $Login) { $Login = Read-Host -Prompt 'Admin login' }
$Login = $Login.Trim().ToLower()
if (-not $Login -or $Login -notmatch "^[^'\\\s]+$") { Write-Host 'Login must be one word without quotes or spaces.'; exit 1 }
if (-not $Password) {
  $Password = Read-Plain 'Admin password (8+ characters)'
  if ($Password -cne (Read-Plain 'Repeat the password')) { Write-Host 'Passwords do not match.'; exit 1 }
}
if ($Password.Length -lt 8) { Write-Host 'Password must be at least 8 characters.'; exit 1 }

# Same parameters as hashPassword() in js/api.js
$salt = New-Object byte[] 16
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($salt)
$kdf = New-Object Security.Cryptography.Rfc2898DeriveBytes($Password, $salt, 150000, [Security.Cryptography.HashAlgorithmName]::SHA256)
$hash = [Convert]::ToBase64String($kdf.GetBytes(32))
$saltB64 = [Convert]::ToBase64String($salt)

# Replace only the admin line, keeping the rest of the config
$file = Join-Path $root 'js\config.js'
$config = [IO.File]::ReadAllText($file, $utf8)
$line = "  admin: { login: '$Login', hash: '$hash', salt: '$saltB64' },"
$updated = [regex]::Replace($config, '(?m)^  admin: .*,\r?$', $line.Replace('$', '$$'))
if ($updated -eq $config -and $config -notmatch [regex]::Escape($line)) { Write-Host "Couldn't find the admin line in js/config.js"; exit 1 }
[IO.File]::WriteAllText($file, $updated, $utf8)
Write-Host "Admin login '$Login' saved to js/config.js"
& (Join-Path $root 'build.ps1')
