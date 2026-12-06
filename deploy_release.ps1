param(
    [string]$Version = "1.0.3",
    [string]$ItchTarget = "",      # VD: "yourname/hue-3d-campus"
    [string]$UnityBuildDir = ""    # VD: "C:\Builds\HueCampus_Win"
)

Write-Host "=== HUE 3D CAMPUS AUTO-RELEASE PIPELINE v$Version ===" -ForegroundColor Cyan

# 1. Auto-deploy Web 3D Online + Teacher Dashboard (GitHub -> Render.com HTTPS Free Tier)
Set-Location "C:\Users\Windows\.gemini\antigravity\scratch\campus_3d_khkt\HueGame_Online"
if (Test-Path ".git") {
    git add .
    git commit -m "Release v$Version - Auto-deploy Hue 3D Campus & Teacher Dashboard"
    git push origin main
    Write-Host "[OK] Pushed to GitHub -> Render.com is auto-deploying HTTPS..." -ForegroundColor Green
} else {
    Write-Host "[INFO] Chua init git. Chay 'git init' va gan remote GitHub de bat auto-deploy Render." -ForegroundColor Yellow
}

# 2. Deploy Firebase Firestore Security Rules (neu da cai Firebase CLI)
if (Get-Command firebase -ErrorAction SilentlyContinue) {
    firebase deploy --only firestore:rules
    Write-Host "[OK] Firestore Security Rules updated." -ForegroundColor Green
}

# 3. Auto-push Unity Windows Build len itch.io bang Butler CLI (neu co chi dinh)
if ($ItchTarget -ne "" -and $UnityBuildDir -ne "" -and (Test-Path $UnityBuildDir)) {
    if (Get-Command butler -ErrorAction SilentlyContinue) {
        butler push $UnityBuildDir "${ItchTarget}:windows" --userversion $Version
        Write-Host "[OK] Uploaded Unity Build v$Version to itch.io ($ItchTarget)." -ForegroundColor Green
    } else {
        Write-Host "[WARN] Chua cai Butler CLI (tai tai https://itch.io/docs/butler/)." -ForegroundColor Yellow
    }
}

Write-Host "=== DONE! Health Check: /api/health | Teacher Dashboard: /teacher.html (PIN: 2026) ===" -ForegroundColor Cyan
