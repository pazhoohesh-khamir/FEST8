$ErrorActionPreference = 'Stop'

function Get-ProjectDirectory($baseDirectory, $pickDirectory) {
    $folderName = 'پوشه اثر'
    $neighbor = Join-Path $baseDirectory $folderName
    if (Test-Path -LiteralPath $neighbor -PathType Container) { return $neighbor }

    $selected = & $pickDirectory $baseDirectory
    if (!$selected) { return }
    $neighbor = Join-Path $selected $folderName
    if (Test-Path -LiteralPath $neighbor -PathType Container) { return $neighbor }
    return $selected
}

function Select-ProjectDirectory($baseDirectory) {
    Add-Type -AssemblyName System.Windows.Forms
    $dialog = New-Object Windows.Forms.FolderBrowserDialog
    try {
        $dialog.Description = 'پوشه اثر را برای بررسی انتخاب کنید.'
        $dialog.SelectedPath = $baseDirectory
        $dialog.ShowNewFolderButton = $false
        if ($dialog.ShowDialog() -eq [Windows.Forms.DialogResult]::OK) { return $dialog.SelectedPath }
    } finally {
        $dialog.Dispose()
    }
}

function Get-ProjectFiles($directory) {
    $root = (Get-Item -LiteralPath $directory -Force).FullName.TrimEnd('\')
    $pending = New-Object 'System.Collections.Generic.Stack[string]'
    $pending.Push($root + '\')
    while ($pending.Count) {
        foreach ($item in Get-ChildItem -LiteralPath ($pending.Pop()) -Force -ErrorAction Stop) {
            if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { continue }
            if ($item.PSIsContainer) {
                $pending.Push($item.FullName)
            } else {
                $path = $item.FullName.Substring($root.Length + 1).Replace('\', '/')
                $hash = $null
                if ($item.Length -le 32MB) {
                    $hash = (Get-FileHash -LiteralPath $item.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
                }
                @{ path = $path; size = $item.Length; hash = $hash }
            }
        }
    }
}

function New-ProjectReport($encodedHtml, $files) {
    $html = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($encodedHtml))
    $json = ConvertTo-Json -InputObject @($files) -Compress
    $encoded = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($json))
    $expression = 'const INITIAL_FILES = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob("' + $encoded + '"), c => c.charCodeAt(0))));'
    return $html.Replace('const INITIAL_FILES = null;', $expression)
}

function Start-ProjectChecker($launcher, $encodedHtml) {
    $base = Split-Path -LiteralPath $launcher
    $directory = Get-ProjectDirectory $base ${function:Select-ProjectDirectory}
    if (!$directory) { return }

    $report = New-ProjectReport $encodedHtml @(Get-ProjectFiles $directory)
    $output = Join-Path ([IO.Path]::GetTempPath()) ('FEST8-' + [Guid]::NewGuid().ToString('N') + '.html')
    [IO.File]::WriteAllText($output, $report, [Text.Encoding]::UTF8)
    Start-Process -FilePath $output
}
