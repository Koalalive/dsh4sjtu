# dsh launcher - SJTU Zhiyuan-1 gateway, minimum request count
# usage:  .\dsh.ps1 web
#         .\dsh.ps1 headless "task"
$env:DEEPSEEK_API_KEY = $env:DSH_API_KEY
if (-not $env:DEEPSEEK_API_KEY) { throw 'set $env:DSH_API_KEY first' }
$env:DSH_HOME            = "$env:USERPROFILE\dsh-home"
$env:DSH_CLIENT_TITLE    = '4SJTU'
# Node 24 ignores HTTP_PROXY for fetch unless this is set
$env:HTTP_PROXY         = 'http://127.0.0.1:7890'
$env:HTTPS_PROXY        = 'http://127.0.0.1:7890'
$env:NODE_USE_ENV_PROXY = '1'
# mihomo routes github to a dead path; github + SJTU must go direct
$env:NO_PROXY           = 'github.com,.github.com,api.github.com,raw.githubusercontent.com,models.sjtu.edu.cn,.sjtu.edu.cn,localhost,127.0.0.1'
$env:DSH_PERMISSION_MODE = 'workspace-write'   # approval policy derives to 'ask'

$overlay = "$env:USERPROFILE\dsh-overlay.yml"
$preset  = "$env:USERPROFILE\dsh-preset.yml"
$rest    = @($args | Select-Object -Skip 1)

switch ($args[0]) {
  'web'      { & npm exec -y --package '@deepseek-ai/dsh' -- dsh web --patch $overlay --patch $preset @rest }
  'headless' { & npm exec -y --package '@deepseek-ai/dsh' -- dsh --profile headless --patch $overlay @rest }
  default    { & npm exec -y --package '@deepseek-ai/dsh' -- dsh --patch $overlay @args }
}




