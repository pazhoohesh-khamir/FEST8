$ErrorActionPreference = 'Stop'
$source = [IO.File]::ReadAllText((Join-Path $PSScriptRoot '../src/checker-windows.ps1'), [Text.Encoding]::UTF8)
. ([scriptblock]::Create($source))

$base = Join-Path ([IO.Path]::GetTempPath()) ('FEST8-check-' + [Guid]::NewGuid().ToString('N'))
$projectName = -join (0x067e, 0x0648, 0x0634, 0x0647, 0x0020, 0x0627, 0x062b, 0x0631 | ForEach-Object { [char]$_ })
$neighbor = Join-Path $base $projectName
$alternative = Join-Path $base 'another'
try {
    New-Item -Path $neighbor, $alternative -ItemType Directory -Force | Out-Null
    $actual = Get-ProjectDirectory $base { throw 'Folder picker opened with an existing sibling' }
    if ($actual -cne $neighbor) { throw 'The sibling folder was not selected' }
    if (@(Get-ProjectFiles $neighbor).Count -ne 0) { throw 'Empty project did not stay empty' }

    $doc = Join-Path $neighbor 'report.txt'
    [IO.File]::WriteAllText($doc, '1234', [Text.Encoding]::ASCII)
    $files = @(Get-ProjectFiles $neighbor)
    if ($files.Count -ne 1 -or $files[0].path -cne 'report.txt' -or $files[0].size -ne 4) {
        throw 'Incorrect file metadata'
    }

    $template = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes('<script>const INITIAL_FILES = null;</script>'))
    $result = New-ProjectReport $template $files
    $encoded = [regex]::Match($result, 'atob\("([^"]+)"\)').Groups[1].Value
    $decoded = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($encoded)) | ConvertFrom-Json
    if ($decoded.path -cne 'report.txt') { throw 'Report lacks checker input' }

    Remove-Item -LiteralPath $neighbor -Recurse -Force
    $actual = Get-ProjectDirectory $base { param($start) if ($start -cne $base) { throw 'Unexpected starting folder' }; $alternative }
    if ($actual -cne $alternative) { throw 'The chosen folder was not returned' }
    if (Get-ProjectDirectory $base { return }) { throw 'Cancellation should return no project' }

    Write-Output 'Windows checker folder selection, metadata and offline report passed.'
} finally {
    if (Test-Path -LiteralPath $base) { Remove-Item -LiteralPath $base -Recurse -Force }
}
