# Uninstall flow: removes the app folder and its user PATH entries.

function Invoke-Instl {
    Initialize-InstlUi
    Write-InstlHeader "$(Format-Code "$InstlOwner/$InstlRepo") $(Format-Dim 'uninstall')"
    Resolve-InstlPaths

    # INSTL_HOME may point at a folder with other content. Only a folder with
    # a receipt is an install.
    if ((Test-Path -LiteralPath $Instl.AppDir) -and -not (Test-Path -LiteralPath $Instl.Receipt) -and
        @(Get-ChildItem -LiteralPath $Instl.AppDir -Force).Count -gt 0) {
        Stop-Instl "$(Format-Tilde $Instl.AppDir) is not an installer.dev install" @('It holds no install receipt, so it was left alone. Remove it yourself if it should go.')
    }

    $removed = $false
    # Only folders of this install leave the PATH, whatever the receipt lists.
    $dirs = @($Instl.AppDir)
    foreach ($dir in (Get-InstlReceipt 'path')) {
        if ((Test-InstlInside $dir $Instl.AppDir) -and $dirs -notcontains $dir) { $dirs += $dir }
    }
    if (Test-Path -LiteralPath $Instl.AppDir) {
        $version = Get-InstlReceipt 'version'
        try {
            Remove-Item -LiteralPath $Instl.AppDir -Recurse -Force
        } catch {
            Stop-Instl "Could not remove $(Format-Tilde $Instl.AppDir)" @('A program from this install is probably still running. Close it and run the command again.')
        }
        $Instl.Changed = $true
        $parent = Split-Path -Parent $Instl.AppDir
        if (-not (Get-ChildItem -LiteralPath $parent -Force)) { Remove-Item -LiteralPath $parent }
        $suffix = if ($version.Count -gt 0) { ' ' + (Format-Dim "$($Instl.G.Dot) $($version[0])") } else { '' }
        Write-InstlStep 'Removed' "$(Format-Tilde $Instl.AppDir)$suffix"
        $removed = $true
    }
    $userPath = Get-InstlUserPath
    $cleaned = Remove-InstlPathEntries $userPath $dirs
    if ($cleaned -ne (@($userPath -split ';' | Where-Object { $_ }) -join ';')) {
        Set-InstlUserPath $cleaned
        Write-InstlStep 'PATH' 'removed its folder from the user PATH'
        $removed = $true
    }
    Remove-InstlFromSessionPath $dirs

    Write-InstlBar
    if ($removed) {
        Write-InstlEnd 'Done'
    } else {
        Write-InstlEnd "$InstlOwner/$InstlRepo is not installed in $(Format-Tilde $Instl.Home)"
    }
}
