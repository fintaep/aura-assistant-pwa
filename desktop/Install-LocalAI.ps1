param([switch]$CpuOnly)
$ErrorActionPreference = 'Stop'
if (-not [Environment]::Is64BitOperatingSystem) { throw 'Windows x64 is required.' }
$runtimeDir = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..\KAIROZ-Runtime'))
New-Item -ItemType Directory -Force -Path $runtimeDir | Out-Null

function Save-KairozDownload([string]$Uri, [string]$Destination, [string]$Digest) {
    if (Test-Path -LiteralPath $Destination) {
        if ((Get-FileHash -LiteralPath $Destination).Hash -ne $Digest) {
            throw "Existing file differs from pinned release. Review $Destination"
        }
        return
    }
    $tempFile = "$Destination.part"
    curl.exe --fail --location --retry 3 --continue-at - --output $tempFile $Uri
    if ($LASTEXITCODE -ne 0) { throw "Download interrupted. Run again to resume $Destination" }
    if ((Get-FileHash -LiteralPath $tempFile).Hash -ne $Digest) {
        throw "Downloaded file failed SHA-256 verification. Review $tempFile"
    }
    Move-Item -LiteralPath $tempFile -Destination $Destination
}

$baseUri = 'https://github.com/ggml-org/llama.cpp/releases/download/b13361'
if ($CpuOnly) {
    $archive = Join-Path $runtimeDir 'llama.zip'
    $folder = Join-Path $runtimeDir 'llama-b13361'
    Save-KairozDownload "$baseUri/llama-b13361-bin-win-cpu-x64.zip" $archive '1f5697de2e5a40aedc7ac3397603e1ff48babf8ee0e9fdabbb48155e68ba30dd'
} else {
    $archive = Join-Path $runtimeDir 'vulkan.zip'
    $folder = Join-Path $runtimeDir 'llama-vulkan'
    Save-KairozDownload "$baseUri/llama-b13361-bin-win-vulkan-x64.zip" $archive '987b5fc2058fdbefac6cd17eeafb3cc64304ecb3a9a829ea9f1f3b88ed7467e4'
}
if (-not (Test-Path -LiteralPath (Join-Path $folder 'llama-server.exe'))) {
    Expand-Archive -LiteralPath $archive -DestinationPath $folder
}
$modelUri = 'https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/resolve/main/Qwen3.5-4B-Q4_K_M.gguf?download=true'
Save-KairozDownload $modelUri (Join-Path $runtimeDir 'Qwen3.5-4B.gguf') '00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4'
Write-Output "Local files ready in $runtimeDir"
Write-Output 'Run Start-KAIROZ.cmd and choose auto or llama.cpp in Settings.'
