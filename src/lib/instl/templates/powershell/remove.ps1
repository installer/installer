# Remove flow: removes every install under $Instl.Home, the instl folder
# itself and the user PATH entries that point into it. It lists all of it and
# asks first.

# Tests whether a PATH entry points into the instl folder.
function Test-InstlOwnedEntry([string]$Entry) {
    # INSTL_HOME may be written with forward slashes.
    $expanded = [Environment]::ExpandEnvironmentVariables($Entry).Replace('/', '\').TrimEnd('\')
    $root = $Instl.Home.Replace('/', '\').TrimEnd('\')
    return $expanded -ieq $root -or $expanded.StartsWith($root + '\', [StringComparison]::OrdinalIgnoreCase)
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
    $answer = Read-Host "$(Format-Dim $Instl.G.Bar)  [y/N]"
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
                $installs += @{ Repo = "$($ownerDir.Name)/$($repoDir.Name)"; Version = $(if ($version.Count -gt 0) { $version[0] } else { '' }) }
            }
        }
    }
    $userPath = Get-InstlUserPath
    $ownedEntries = @($userPath -split ';' | Where-Object { $_ -and (Test-InstlOwnedEntry $_) })

    if ($installs.Count -eq 0 -and $ownedEntries.Count -eq 0 -and -not (Test-Path -LiteralPath $Instl.Home)) {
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

    if (Test-Path -LiteralPath $Instl.Home) {
        try {
            Remove-Item -LiteralPath $Instl.Home -Recurse -Force
        } catch {
            Stop-Instl "Could not remove $(Format-Tilde $Instl.Home)" @('A program from one of the installs is probably still running. Close it and run the command again.')
        }
        $Instl.Changed = $true
        Write-InstlStep 'Removed' (Format-Tilde $Instl.Home)
    }
    if ($ownedEntries.Count -gt 0) {
        $kept = @($userPath -split ';' | Where-Object { $_ -and -not (Test-InstlOwnedEntry $_) })
        Set-InstlUserPath ($kept -join ';')
        $Instl.Changed = $true
        Write-InstlStep 'PATH' 'removed its entries from the user PATH'
    }
    $env:Path = (@($env:Path -split ';' | Where-Object { $_ -and -not (Test-InstlOwnedEntry $_) })) -join ';'

    Write-InstlBar
    Write-InstlEnd 'Done. installer.dev left nothing behind'
}
