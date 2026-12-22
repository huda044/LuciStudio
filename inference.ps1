$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$dir="$env:LOCALAPPDATA\LuciStudio\inference"
$appPath="$PSScriptRoot\LuciStudio.exe"
$model="$dir\Qwen2.5-Coder-1.5B-Instruct-Q4_K_M.gguf"
$enginePath="$dir\cpu\llama-server.exe"
$bridgeScript="$PSScriptRoot\mcp-probe.cjs"
$agentBridgeScript="$PSScriptRoot\agent-bridge.cjs"
$tokenFile="$env:LOCALAPPDATA\LuciStudio\bridge-token.txt"
$engine=$null
$bridge=$null
$agentBridge=$null
$bridgeToken=$null

function Stop-ProcessTree {
 param([AllowNull()][System.Diagnostics.Process]$Process)
 if($null -eq $Process){return}
 try{
  if($Process.HasExited){return}
  & taskkill.exe /PID $Process.Id /T /F 2>$null | Out-Null
  if(-not $Process.WaitForExit(5000)){
   Write-Host "Warning: process $($Process.Id) did not exit within 5 seconds after taskkill."
  }
 }catch{
  # Cleanup must never mask the original error.
  Write-Host "Warning: failed to stop process $($Process.Id): $($_.Exception.Message)"
 }
}

function Wait-PortOwner {
 param([int]$Port,[System.Diagnostics.Process]$Process,[string]$Name)
 $deadline=(Get-Date).AddSeconds(10)
 while($true){
  if($Process.HasExited){throw "$Name exited (code $($Process.ExitCode)) before listening on 127.0.0.1:$Port."}
  $conn=Get-NetTCPConnection -State Listen -LocalPort $Port -LocalAddress '127.0.0.1' -EA SilentlyContinue | Select-Object -First 1
  if($conn -and $conn.OwningProcess -eq $Process.Id){return}
  if((Get-Date) -gt $deadline){throw "$Name did not listen on 127.0.0.1:$Port within 10 seconds."}
  Start-Sleep -Milliseconds 250
 }
}

foreach($required in @($appPath,$enginePath,$model,$bridgeScript,$agentBridgeScript)){
 if(-not (Test-Path -LiteralPath $required -PathType Leaf)){throw "Required file not found: $required"}
}
$nodeCmd=Get-Command node.exe -CommandType Application -EA SilentlyContinue | Select-Object -First 1
if(-not $nodeCmd){throw 'node.exe not found on PATH. Install Node.js 20 or newer and retry.'}
$node=$nodeCmd.Source
if ((Get-FileHash $model).Hash -ne 'cc324af070c2ecbfd324a30884d2f951a7ff756aba85cb811a6ec436933bb046'){throw 'Unexpected model file.'}
if(Get-NetTCPConnection -State Listen -LocalPort 49351 -EA SilentlyContinue){throw 'Local AI port is busy.'}
$flags='--offline --no-ui --no-agent --no-ui-mcp-proxy --no-slots --no-cache-prompt --log-disable --host 127.0.0.1 --port 49351 --cors-origins http://tauri.localhost,https://tauri.localhost --no-cors-credentials --alias luci-qwen-coder --ctx-size 4096 --parallel 1 --threads 4 --model "'+$model+'"'
try{
 $engine=Start-Process $enginePath -WorkingDirectory "$dir\cpu" -WindowStyle Hidden -ArgumentList $flags -PassThru
 $deadline=(Get-Date).AddSeconds(60)
 while($true){
   if($engine.HasExited){throw "Local inference stopped: $($engine.ExitCode)"}
   if((Get-Date) -gt $deadline){throw 'Startup timed out.'}
   try{
     $health=Invoke-RestMethod 'http://127.0.0.1:49351/health' -TimeoutSec 2 -MaximumRedirection 0
     if($health -and $health.PSObject.Properties['status'] -and $health.status -eq 'ok'){break}
   }catch{Start-Sleep -Milliseconds 400}
 }
 if((Get-NetTCPConnection -State Listen -LocalPort 49351 -LocalAddress '127.0.0.1').OwningProcess -ne $engine.Id){throw 'Unexpected process.'}
 if (Get-NetTCPConnection -State Listen -LocalPort 49352,49353 -EA SilentlyContinue) { throw 'Studio or agent bridge port is busy.' }
 # Optional per-launch bridge token, OPT-IN ONLY: set LUCI_REQUIRE_BRIDGE_TOKEN=1
 # before launching. When enabled, both bridges get a random token via
 # LUCI_BRIDGE_TOKEN and agent-bridge then REQUIRES header x-luci-token on
 # /chat and /probe, so the UI only keeps working after the user pastes the
 # value from bridge-token.txt into localStorage 'lu.bridge.token'. That is why
 # it is off by default: enabling it without the paste step would break CLI
 # chat. Honest scope: a barrier against casual local processes that do not
 # know the token, NOT protection against a same-user process, which can read
 # the token file or the bridges' environment.
 if($env:LUCI_REQUIRE_BRIDGE_TOKEN -eq '1'){
  $tokenBytes=New-Object byte[] 32
  $rng=[System.Security.Cryptography.RandomNumberGenerator]::Create()
  try{$rng.GetBytes($tokenBytes)}finally{$rng.Dispose()}
  $bridgeToken=([BitConverter]::ToString($tokenBytes)).Replace('-','').ToLowerInvariant()
  $tokenDir=Split-Path -Parent $tokenFile
  if(-not (Test-Path -LiteralPath $tokenDir)){New-Item -ItemType Directory -Path $tokenDir -Force | Out-Null}
  Set-Content -LiteralPath $tokenFile -Value $bridgeToken -Encoding ascii -NoNewline
  $env:LUCI_BRIDGE_TOKEN=$bridgeToken
  Write-Host "Bridge token required. Paste the value from $tokenFile into localStorage 'lu.bridge.token' in the app, or CLI chat will be rejected."
 }
 try{
  $bridge=Start-Process $node -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -ArgumentList 'mcp-probe.cjs --serve' -PassThru
  $agentBridge=Start-Process $node -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -ArgumentList 'agent-bridge.cjs' -PassThru
 }finally{
  # Only the bridges inherit the token; the app started below does not.
  Remove-Item Env:LUCI_BRIDGE_TOKEN -EA SilentlyContinue
 }
 Wait-PortOwner -Port 49352 -Process $bridge -Name 'Studio bridge (mcp-probe.cjs)'
 Wait-PortOwner -Port 49353 -Process $agentBridge -Name 'Agent bridge (agent-bridge.cjs)'
 $healthHeaders=@{Origin='http://tauri.localhost'}
 if($bridgeToken){$healthHeaders['x-luci-token']=$bridgeToken}
 $ready=Invoke-RestMethod 'http://127.0.0.1:49353/health' -Headers $healthHeaders -TimeoutSec 5 -MaximumRedirection 0
 $app=Get-Process LuciStudio -EA SilentlyContinue | Where-Object Path -eq $appPath | Select-Object -First 1
 if($app){
  Write-Host 'Warning: LuciStudio is already running. This launcher started its own engine and bridges; closing LuciStudio will stop them.'
 }else{
  $app=Start-Process $appPath -WorkingDirectory $PSScriptRoot -PassThru
 }
 Write-Host "Local Qwen PID $($engine.Id) | Close LuciStudio to stop."
 $app.WaitForExit()
}finally{
 Stop-ProcessTree $agentBridge
 Stop-ProcessTree $bridge
 Stop-ProcessTree $engine
 Remove-Item Env:LUCI_BRIDGE_TOKEN -EA SilentlyContinue
 if($bridgeToken){Remove-Item -LiteralPath $tokenFile -Force -EA SilentlyContinue}
}
