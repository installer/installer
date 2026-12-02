# Install entry point: installs one repository and adds it to the user PATH.

# Formats a duration for the last line: "412ms", "2.3s", "1m 5s".
function Format-InstlDuration([TimeSpan]$Elapsed) {
    $ms = [long]$Elapsed.TotalMilliseconds
    if ($ms -lt 1000) { return "${ms}ms" }
    if ($ms -lt 60000) { return '{0}.{1}s' -f [math]::Floor($ms / 1000), [math]::Floor(($ms % 1000) / 100) }
    return '{0}m {1}s' -f [math]::Floor($ms / 60000), [math]::Floor(($ms % 60000) / 1000)
}

function Invoke-Instl {
    $clock = [Diagnostics.Stopwatch]::StartNew()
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
            $took = Format-InstlDuration $clock.Elapsed
            Add-InstlToPath $outcome.Dirs
            Write-InstlBar
            Write-InstlEnd "Done in $took. Run $(Format-Command $Instl.FirstCommand) to get started"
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
        $took = Format-InstlDuration $clock.Elapsed

        Add-InstlToPath $outcome.Dirs
        foreach ($command in $outcome.Commands) {
            $first = Get-Command "$($command.Name).exe" -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
            $expected = Join-Path $Instl.AppDir $command.File
            if ($first -and $first.Source -ine $expected) {
                Write-InstlWarn "$(Format-Code $command.Name) resolves to $($first.Source), which comes first on PATH"
            }
        }
        Write-InstlBar
        Write-InstlEnd "Done in $took. Run $(Format-Command $Instl.FirstCommand) to get started"
    } finally {
        Step-InstlSettle
        Remove-Item -LiteralPath $Instl.Temp -Recurse -Force -ErrorAction SilentlyContinue
    }
}
