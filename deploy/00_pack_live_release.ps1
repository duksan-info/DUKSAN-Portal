<# =============================================================================
   DUKSAN Portal 개발 PC 전용 무Git 라이브 업데이트 패치 생성기 (00_pack_live_release.ps1)
   - 운영서버(192.168.200.65)에 Git을 설치하지 않고 ZIP 복사만으로 무중단(Blue-Green) 패치하기 위한 스크립트입니다.
   - 실행 시 release\ 폴더(Git 추적 제외)에 무소스(Zero-Source) 패치 파일을 자동 생성합니다:
     1) DuksanPortal-Live-Update.zip : 일상 화면/기능 업데이트 패치 (~5.9 MB, 원본 소스·소스맵·.env 0개)
     2) DuksanPortal-Live-Full.zip   : (-IncludeFull 지정 시) 최초 오프라인 서버 구축용 (node_modules 포함)

   실행 방법 (개발 PC E:\DuksanPortal):
     npm run pack:live
     (이미 build:pack 완료 직후 재빌드 생략 시: powershell -ExecutionPolicy Bypass -File .\deploy\00_pack_live_release.ps1 -SkipBuild)
============================================================================= #>

param(
    [switch]$SkipBuild,
    [switch]$IncludeFull
)

& {
    [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
    $OutputEncoding = [System.Text.Encoding]::UTF8
    $ErrorActionPreference = "Stop"
    Add-Type -AssemblyName System.IO.Compression.FileSystem

    $ProjectRoot = if ($PSScriptRoot) { Split-Path -Parent $PSScriptRoot } else { (Get-Location).Path }
    Set-Location $ProjectRoot

    Write-Host "==========================================================" -ForegroundColor Cyan
    Write-Host "  DUKSAN Portal 무Git 라이브 업데이트 패치(ZIP) 패키징 시작" -ForegroundColor Cyan
    Write-Host "==========================================================" -ForegroundColor Cyan

    # 1. TypeScript 검증 및 프로덕션 선빌드 패키징 (SkipBuild 미지정 시 최신 소스 보장)
    if (-not $SkipBuild) {
        Write-Host "[1/4] TypeScript 검증(typecheck) 및 프로덕션 선빌드(build:pack) 실행 중..." -ForegroundColor Cyan
        npm.cmd run typecheck
        if ($LASTEXITCODE -ne 0) { throw "TypeScript 검증(typecheck) 실패" }

        $PrevAppEnv = $env:APP_ENV
        $PrevNextPublicAppEnv = $env:NEXT_PUBLIC_APP_ENV
        try {
            $env:APP_ENV = "production"
            $env:NEXT_PUBLIC_APP_ENV = "production"
            npm.cmd run build:pack
            if ($LASTEXITCODE -ne 0) { throw "프로덕션 선빌드 패키징(build:pack) 실패" }
        } finally {
            $env:APP_ENV = $PrevAppEnv
            $env:NEXT_PUBLIC_APP_ENV = $PrevNextPublicAppEnv
        }
    } else {
        Write-Host "[1/4] -SkipBuild 지정됨 -> 기존 prebuilt-dist.tar.gz 무결성 검증 수행 중..." -ForegroundColor Cyan
        node .\scripts\prebuilt-bundle.mjs verify
        if ($LASTEXITCODE -ne 0) { throw "기존 런타임 패키지 무결성 검증 실패 (-SkipBuild 없이 실행해 주세요)" }
    }

    $ReleaseDir = Join-Path $ProjectRoot "release"
    New-Item -ItemType Directory -Force -Path $ReleaseDir | Out-Null

    $TempBase = Join-Path $env:TEMP ("duksan-portal-pack-" + [Guid]::NewGuid().ToString("N").Substring(0, 8))
    $StageUpdate = Join-Path $TempBase "update"
    New-Item -ItemType Directory -Force -Path $StageUpdate | Out-Null

    try {
        # 2. 무소스 런타임 필수 파일만 스테이징 (src/, prisma/, Database_*, .env 일체 제외!)
        Write-Host "[2/4] 무소스 런타임 실행 파일 및 배포 스크립트 수집 중 (.env / 원본 소스 제외)..." -ForegroundColor Cyan

        # 런타임 전용 package.json 생성 (prisma/ 없이도 npm install/ci 가능하도록 postinstall 제거)
        $RawPkg = Get-Content (Join-Path $ProjectRoot "package.json") -Raw -Encoding UTF8 | ConvertFrom-Json
        $RuntimePkgObj = [ordered]@{
            name            = $RawPkg.name
            version         = $RawPkg.version
            private         = $true
            scripts         = [ordered]@{
                "prod:start"    = $RawPkg.scripts."prod:start"
                "prod:restart"  = $RawPkg.scripts."prod:restart"
                "prod:stop"     = $RawPkg.scripts."prod:stop"
                "prod:status"   = $RawPkg.scripts."prod:status"
                "prod:logs"     = $RawPkg.scripts."prod:logs"
                "prod:rollback" = $RawPkg.scripts."prod:rollback"
            }
            dependencies    = $RawPkg.dependencies
            devDependencies = $RawPkg.devDependencies
            overrides       = $RawPkg.overrides
        }
        $RuntimePkgJson = ($RuntimePkgObj | ConvertTo-Json -Depth 10) + "`n"
        [System.IO.File]::WriteAllText((Join-Path $StageUpdate "package.json"), $RuntimePkgJson, (New-Object System.Text.UTF8Encoding($false)))

        $FilesToCopy = @(
            "package-lock.json",
            "next.config.mjs",
            "ecosystem.config.cjs",
            ".env.production.example",
            "scripts\bg-gateway.cjs",
            "scripts\prebuilt-bundle.mjs",
            "deploy\01_setup_windows_prod.ps1",
            "deploy\02_deploy_prod_update.ps1",
            "deploy\05_rollback_slot.ps1",
            "deploy\prebuilt-dist.tar.gz",
            "deploy\prebuilt-manifest.json"
        )

        foreach ($Rel in $FilesToCopy) {
            $SrcPath = Join-Path $ProjectRoot $Rel
            $DstPath = Join-Path $StageUpdate $Rel
            if (-not (Test-Path $SrcPath)) {
                throw "필수 배포 파일이 누락되었습니다: $Rel"
            }
            New-Item -ItemType Directory -Force -Path (Split-Path -Parent $DstPath) | Out-Null
            Copy-Item -Path $SrcPath -Destination $DstPath -Force
        }

        if (Test-Path (Join-Path $ProjectRoot "public")) {
            Copy-Item -Path (Join-Path $ProjectRoot "public") -Destination (Join-Path $StageUpdate "public") -Recurse -Force
        }

        $RuntimeGitignore = @(
            "node_modules",
            ".env",
            ".env*.local",
            "logs/",
            ".pm2/",
            ".slots/",
            ".bg-active-slot.json",
            "*.bak",
            ""
        ) -join "`n"
        [System.IO.File]::WriteAllText((Join-Path $StageUpdate ".gitignore"), $RuntimeGitignore, (New-Object System.Text.UTF8Encoding($false)))

        # Windows Server PowerShell 5.1 한글 깨짐 방지를 위해 deploy\*.ps1 에 UTF-8 BOM 강제 적용
        $Utf8Bom = New-Object System.Text.UTF8Encoding($true)
        Get-ChildItem -Path (Join-Path $StageUpdate "deploy") -Filter "*.ps1" -File | ForEach-Object {
            $PsContent = [System.IO.File]::ReadAllText($_.FullName, [System.Text.Encoding]::UTF8).TrimStart([char]0xFEFF)
            [System.IO.File]::WriteAllText($_.FullName, $PsContent, $Utf8Bom)
        }

        $PrebuiltManifest = Get-Content (Join-Path $ProjectRoot "deploy\prebuilt-manifest.json") -Raw -Encoding UTF8 | ConvertFrom-Json
        $Meta = [ordered]@{
            builtAt       = (Get-Date -Format "yyyy-MM-dd HH:mm:ss K")
            mode          = "zero-source-update-patch"
            userPort      = 3000
            adminPort     = 3001
            userBuildId   = $PrebuiltManifest.userBuildId
            adminBuildId  = $PrebuiltManifest.adminBuildId
            archiveSha256 = $PrebuiltManifest.archiveSha256
        } | ConvertTo-Json
        [System.IO.File]::WriteAllText((Join-Path $StageUpdate "deploy\release-manifest.json"), $Meta, (New-Object System.Text.UTF8Encoding($false)))

        # 3. 일상 업데이트 패치 ZIP 생성 (release\DuksanPortal-Live-Update.zip)
        $UpdateZipPath = Join-Path $ReleaseDir "DuksanPortal-Live-Update.zip"
        if (Test-Path $UpdateZipPath) { Remove-Item $UpdateZipPath -Force }
        [System.IO.Compression.ZipFile]::CreateFromDirectory(
            $StageUpdate,
            $UpdateZipPath,
            [System.IO.Compression.CompressionLevel]::Optimal,
            $false
        )
        $UpdateMb = [math]::Round((Get-Item $UpdateZipPath).Length / 1MB, 2)
        Write-Host "[3/4] 업데이트 패치 생성 완료: release\DuksanPortal-Live-Update.zip (${UpdateMb} MB)" -ForegroundColor Green

        # 4. (선택) -IncludeFull 지정 시 오프라인 초기 설치용 Full ZIP 생성
        if ($IncludeFull) {
            Write-Host "[4/4] 최초 설치용 풀 패키지(node_modules 포함) 압축 중..." -ForegroundColor Cyan
            $StageFull = Join-Path $TempBase "full"
            Copy-Item -Path $StageUpdate -Destination $StageFull -Recurse -Force
            $NodeModulesSrc = Join-Path $ProjectRoot "node_modules"
            if (Test-Path $NodeModulesSrc) {
                $null = robocopy $NodeModulesSrc (Join-Path $StageFull "node_modules") /E /NFL /NDL /NJH /NJS /NC /NS /NP
                if ($LASTEXITCODE -ge 8) { throw "node_modules 복사 실패 (robocopy exit $LASTEXITCODE)" }
            }
            $FullZipPath = Join-Path $ReleaseDir "DuksanPortal-Live-Full.zip"
            if (Test-Path $FullZipPath) { Remove-Item $FullZipPath -Force }
            [System.IO.Compression.ZipFile]::CreateFromDirectory(
                $StageFull,
                $FullZipPath,
                [System.IO.Compression.CompressionLevel]::Fastest,
                $false
            )
            $FullMb = [math]::Round((Get-Item $FullZipPath).Length / 1MB, 2)
            Write-Host "[4/4] 풀 패키지 생성 완료: release\DuksanPortal-Live-Full.zip (${FullMb} MB)" -ForegroundColor Green
        } else {
            Write-Host "[4/4] 일상 업데이트 패치 전용 모드 완료 (node_modules 포함 풀 패키지는 -IncludeFull 옵션 사용)" -ForegroundColor Green
        }

        Write-Host ""
        Write-Host "==========================================================" -ForegroundColor Green
        Write-Host "  DUKSAN Portal 라이브 업데이트 패치 생성 완료!" -ForegroundColor Green
        Write-Host "  - 패치 파일 : $UpdateZipPath (${UpdateMb} MB)" -ForegroundColor White
        Write-Host "  - 반영 방법 : 운영서버 C:\DUKSAN-Portal\ 에 ZIP 붙여넣기 후" -ForegroundColor White
        Write-Host "               powershell -ExecutionPolicy Bypass -File .\deploy\02_deploy_prod_update.ps1" -ForegroundColor Yellow
        Write-Host "==========================================================" -ForegroundColor Green
    } finally {
        Remove-Item -Path $TempBase -Recurse -Force -ErrorAction SilentlyContinue
    }
}
