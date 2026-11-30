$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
$tempDir = Join-Path ([IO.Path]::GetTempPath()) ('clearslip-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tempDir | Out-Null
$originalPath = $env:Path

try {
    $node = Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    $nodePath = $null
    if ($node) {
        $npmCli = Join-Path (Split-Path $node.Source) 'node_modules\npm\bin\npm-cli.js'
        $major = & $node.Source -p 'process.versions.node.split(".")[0]'
        if ($LASTEXITCODE -eq 0 -and [int]$major -ge 24 -and (Test-Path -LiteralPath $npmCli)) {
            $nodePath = $node.Source
        }
    }

    if (!$nodePath) {
        $cpu = $env:PROCESSOR_ARCHITEW6432
        if (!$cpu) { $cpu = $env:PROCESSOR_ARCHITECTURE }
        $arch = switch ($cpu) {
            'ARM64' { 'arm64' }
            'AMD64' { 'x64' }
            default { throw 'ClearSlip requires 64-bit Windows (x64 or ARM64).' }
        }
        Write-Host 'Downloading portable Node.js 24 from nodejs.org...'
        $nodeDist = 'https://nodejs.org/dist/latest-v24.x'
        $manifest = (Invoke-WebRequest "$nodeDist/SHASUMS256.txt" -UseBasicParsing).Content
        $pattern = "(?m)^([0-9a-f]{64})\s+(node-(v24\.[0-9]+\.[0-9]+)-win-$arch\.zip)\r?$"
        $entry = [Regex]::Match($manifest, $pattern)
        if (!$entry.Success) { throw 'Node.js archive checksum was not found.' }
        $archiveName = $entry.Groups[2].Value
        $archive = Join-Path $tempDir $archiveName
        $version = $entry.Groups[3].Value
        Invoke-WebRequest "https://nodejs.org/dist/$version/$archiveName" -UseBasicParsing -OutFile $archive
        if ((Get-FileHash -Algorithm SHA256 -LiteralPath $archive).Hash -ne $entry.Groups[1].Value) {
            throw 'Node.js archive checksum did not match.'
        }
        Expand-Archive -LiteralPath $archive -DestinationPath $tempDir
        $nodePath = Join-Path (Join-Path $tempDir ([IO.Path]::GetFileNameWithoutExtension($archiveName))) 'node.exe'
    }
    $env:Path = (Split-Path $nodePath) + ';' + $originalPath

    $tag = 'installer-v1.0.0'
    Write-Host 'Downloading ClearSlip from GitHub...'
    $sourceZip = Join-Path $tempDir 'clearslip.zip'
    Invoke-WebRequest "https://github.com/itchampclub/ClearSlip/archive/refs/tags/$tag.zip" -UseBasicParsing -OutFile $sourceZip
    Expand-Archive -LiteralPath $sourceZip -DestinationPath $tempDir
    & $nodePath (Join-Path $tempDir "ClearSlip-$tag/scripts/install-cloudflare.mjs")
    if ($LASTEXITCODE -ne 0) { throw 'ClearSlip installation stopped. See the message above.' }
} finally {
    $env:Path = $originalPath
    Remove-Item -LiteralPath $tempDir -Recurse -Force
}
