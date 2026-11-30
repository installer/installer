# Uninstall flow: removes the app folder, its user PATH entries and anything
# the previous generation of instl.sh left behind.

function Invoke-Instl {
    Initialize-InstlUi
    Write-InstlHeader "$(Format-Code "$InstlOwner/$InstlRepo") $(Format-Dim 'uninstall')"
    Resolve-InstlPaths

    $removed = $false
    $dirs = @(Get-InstlReceipt 'path')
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
    if (-not ($dirs -contains $Instl.AppDir)) { $dirs += $Instl.AppDir }

    if (Test-Path -LiteralPath $Instl.LegacyDir) {
        Remove-Item -LiteralPath $Instl.LegacyDir -Recurse -Force
        Write-InstlStep 'Removed' $Instl.LegacyDir
        $removed = $true
    }
    $dirs += $Instl.LegacyDir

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
