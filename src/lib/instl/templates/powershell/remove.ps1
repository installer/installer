# Remove flow: removes every install under $Instl.Home, the instl folder
# itself once it is empty and the user PATH entries that point into the
# installs. It lists all of it and asks first.

# Tests whether a PATH entry points into one of the installs.
function Test-InstlOwnedEntry([string]$Entry, [string[]]$InstallDirs) {
    $expanded = [Environment]::ExpandEnvironmentVariables($Entry)
    foreach ($dir in $InstallDirs) {
        if (Test-InstlInside $expanded $dir) { return $true }
    }
    return $false
}

# Removes the staging folder, the owner folders that are empty and the instl
# folder when it is empty. INSTL_HOME may point at a folder with other
# content, and that content stays.
function Remove-InstlEmptyHome {
    if (-not (Test-Path -LiteralPath $Instl.Home)) { return }
    Remove-Item -LiteralPath (Join-Path $Instl.Home '.staging') -Recurse -Force -ErrorAction SilentlyContinue
    $folders = @(Get-ChildItem -LiteralPath $Instl.Home -Directory -Force | ForEach-Object { $_.FullName }) + @($Instl.Home)
    foreach ($folder in $folders) {
        if (@(Get-ChildItem -LiteralPath $folder -Force).Count -eq 0) {
            Remove-Item -LiteralPath $folder -Force -ErrorAction SilentlyContinue
        }
    }
}

# Asks before anything is removed. Without a console, INSTL_YES=1 stands in
# for the answer. Returns $false when the answer is no.
function Confirm-InstlRemoval {
    if ($env:INSTL_YES -eq '1') { return $true }
    $interactive = [Environment]::UserInteractive -and -not [Console]::IsInputRedirected -and -not $env:CI
    if (-not $interactive) {
        Stop-Instl 'Nothing removed without a confirmation' @('Run the command in a terminal to answer the question, or set $env:INSTL_YES = ''1'' to remove without asking.')
    }
    Write-InstlLine "$($Instl.C.Green)$($Instl.G.Head)$($Instl.C.Reset)  Remove all of this?"
    $answer = Read-InstlAnswer "$(Format-Dim $Instl.G.Bar)  [y/N]"
    return $answer -match '^(y|yes)$'
}

function Invoke-Instl {
    Initialize-InstlUi
    Write-InstlHeader "$(Format-Code 'remove') $(Format-Dim 'everything')"
    Resolve-InstlHome

    $installs = @()
    if (Test-Path -LiteralPath $Instl.Home) {
        foreach ($ownerDir in @(Get-ChildItem -LiteralPath $Instl.Home -Directory | Sort-Object Name)) {
            foreach ($repoDir in @(Get-ChildItem -LiteralPath $ownerDir.FullName -Directory | Sort-Object Name)) {
                $Instl.Receipt = Join-Path $repoDir.FullName '.instl-receipt'
                if (-not (Test-Path -LiteralPath $Instl.Receipt)) { continue }
                $version = Get-InstlReceipt 'version'
                $installs += @{ Repo = "$($ownerDir.Name)/$($repoDir.Name)"; Dir = $repoDir.FullName; Version = $(if ($version.Count -gt 0) { $version[0] } else { '' }) }
            }
        }
    }
    $installDirs = @($installs | ForEach-Object { $_.Dir })
    $ownedEntries = @((Get-InstlUserPath) -split ';' | Where-Object { $_ -and (Test-InstlOwnedEntry $_ $installDirs) })

    if ($installs.Count -eq 0 -and $ownedEntries.Count -eq 0) {
        Remove-InstlEmptyHome
        Write-InstlEnd 'Nothing to remove, installer.dev installed nothing for this user'
        return
    }

    $noun = if ($installs.Count -eq 1) { 'install' } else { 'installs' }
    Write-InstlStep 'Installs' "$($installs.Count) $noun $(Format-Dim "in $(Format-Tilde $Instl.Home)")"
    foreach ($install in $installs) {
        $suffix = if ($install.Version) { ' ' + (Format-Dim "$($Instl.G.Dot) $($install.Version)") } else { '' }
        Write-InstlNote "$($install.Repo)$suffix"
    }
    if ($ownedEntries.Count -gt 0) {
        $noun = if ($ownedEntries.Count -eq 1) { 'entry' } else { 'entries' }
        Write-InstlStep 'PATH' "$($ownedEntries.Count) user PATH $noun"
    }
    Write-InstlBar
    if (-not (Confirm-InstlRemoval)) {
        Write-InstlBar
        Write-InstlEnd 'Nothing was changed'
        return
    }

    foreach ($install in $installs) {
        try {
            Remove-Item -LiteralPath $install.Dir -Recurse -Force
        } catch {
            Stop-Instl "Could not remove $(Format-Tilde $install.Dir)" @('A program from this install is probably still running. Close it and run the command again.')
        }
        $Instl.Changed = $true
    }
    Remove-InstlEmptyHome
    if (-not (Test-Path -LiteralPath $Instl.Home)) {
        Write-InstlStep 'Removed' (Format-Tilde $Instl.Home)
    } elseif ($installs.Count -gt 0) {
        $noun = if ($installs.Count -eq 1) { 'install' } else { 'installs' }
        Write-InstlStep 'Removed' "$($installs.Count) $noun"
        Write-InstlNote "$(Format-Tilde $Instl.Home) stays, it holds files that installer.dev did not install"
    }
    if ($ownedEntries.Count -gt 0) {
        # The answer may have taken a while, and another installer may have
        # changed the user PATH since the first read.
        $kept = @((Get-InstlUserPath) -split ';' | Where-Object { $_ -and -not (Test-InstlOwnedEntry $_ $installDirs) })
        Set-InstlUserPath ($kept -join ';')
        $Instl.Changed = $true
        Write-InstlStep 'PATH' 'removed its entries from the user PATH'
    }
    $env:Path = (@($env:Path -split ';' | Where-Object { $_ -and -not (Test-InstlOwnedEntry $_ $installDirs) })) -join ';'

    Write-InstlBar
    Write-InstlEnd 'Done. installer.dev left nothing behind'
}
