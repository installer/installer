# Install entry point: installs one repository and adds it to the user PATH.

function Invoke-Instl {
    # Windows PowerShell 5.1 downloads far slower while it draws a progress bar.
    $ProgressPreference = 'SilentlyContinue'
    Initialize-InstlNetwork
    Initialize-InstlUi
    Write-InstlHeader (Format-Code "$InstlOwner/$InstlRepo")
    $hostArch = Get-InstlArch
    $avx2 = Test-InstlAvx2
    Write-InstlDebug "PowerShell $($PSVersionTable.PSVersion) arch=$hostArch avx2=$avx2"
    Resolve-InstlPaths
    New-InstlTemp
    try {
        $outcome = Install-InstlRelease $hostArch $avx2
        $Instl.FirstCommand = $outcome.FirstCommand
        if ($outcome.Result -eq 'current') {
            Write-InstlStep 'Installed' "$($outcome.Tag) is already installed $(Format-Dim "$($Instl.G.Dot) set INSTL_FORCE=1 to reinstall")"
            Add-InstlToPath $outcome.Dirs
            Write-InstlBar
            Write-InstlEnd "Done. Run $(Format-Code $Instl.FirstCommand) to get started"
            return
        }

        if ($outcome.Result -eq 'upgraded') {
            Write-InstlStep 'Upgraded' "$($outcome.Previous) $($Instl.G.Arrow) $($outcome.Tag) $(Format-Dim "$($Instl.G.Dot) $(Format-Tilde $Instl.AppDir)")"
        } else {
            Write-InstlStep 'Installed' (Format-Tilde $Instl.AppDir)
        }
        $label = 'Commands'
        foreach ($command in $outcome.Commands) {
            Write-InstlStep $label "$(Format-Code $command.Name) $(Format-Dim "$($Instl.G.Arrow) $(Format-Tilde (Join-Path $Instl.AppDir $command.File))")"
            $label = ''
        }

        Add-InstlToPath $outcome.Dirs
        foreach ($command in $outcome.Commands) {
            $first = Get-Command "$($command.Name).exe" -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
            $expected = Join-Path $Instl.AppDir $command.File
            if ($first -and $first.Source -ine $expected) {
                Write-InstlWarn "$(Format-Code $command.Name) resolves to $($first.Source), which comes first on PATH"
            }
        }
        Write-InstlBar
        Write-InstlEnd "Done. Run $(Format-Code $Instl.FirstCommand) to get started"
    } finally {
        Step-InstlSettle
        Remove-Item -LiteralPath $Instl.Temp -Recurse -Force -ErrorAction SilentlyContinue
    }
}
