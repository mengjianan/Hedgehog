# 每日新闻：抓取 → 只提 Gitee（GitHub 镜像照旧自动跟）
# 手动跑一次：powershell -ExecutionPolicy Bypass -File scripts/daily-news.ps1
# 注册每日 07:00：
#   schtasks /Create /TN hedgehog-news /SC DAILY /ST 07:00 /TR "powershell -WindowStyle Hidden -ExecutionPolicy Bypass -File D:\Projects\hedgehog\scripts\daily-news.ps1"
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)

python scripts/fetch_news.py
if ($LASTEXITCODE -ne 0) { Write-Output 'fetch_news.py 失败：保留旧数据，不提交'; exit 1 }

git add data/news.json
git diff --cached --quiet
if ($LASTEXITCODE -eq 0) { Write-Output '新闻没变，跳过提交'; exit 0 }

git commit -m ("news: " + (Get-Date -Format 'yyyy-MM-dd')) | Out-Null
git push origin HEAD
Write-Output ('已推送 ' + (git rev-parse --short HEAD))
