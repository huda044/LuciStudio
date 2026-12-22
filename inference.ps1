$ErrorActionPreference='Stop'
$dir="$env:LOCALAPPDATA\LuciStudio\inference"
$appPath="$PSScriptRoot\LuciStudio.exe"
$model="$dir\Qwen2.5-Coder-1.5B-Instruct-Q4_K_M.gguf"
if ((Get-FileHash $model).Hash -ne 'cc324af070c2ecbfd324a30884d2f951a7ff756aba85cb811a6ec436933bb046'){throw 'Unexpected model file.'}
if(Get-NetTCPConnection -State Listen -LocalPort 49351 -EA SilentlyContinue){throw 'Local AI port is busy.'}
$flags='--offline --no-ui --no-agent --no-ui-mcp-proxy --no-slots --no-cache-prompt --log-disable --host 127.0.0.1 --port 49351 --cors-origins http://tauri.localhost,https://tauri.localhost --no-cors-credentials --alias luci-qwen-coder --ctx-size 4096 --parallel 1 --threads 4 --model "'+$model+'"'
$engine=Start-Process "$dir\cpu\llama-server.exe" -WorkingDirectory "$dir\cpu" -WindowStyle Hidden -ArgumentList $flags -PassThru
try{
 $deadline=(Get-Date).AddSeconds(60)
 while($true){
   if($engine.HasExited){throw "Local inference stopped: $($engine.ExitCode)"}
   if((Get-Date) -gt $deadline){throw 'Startup timed out.'}
   try{$health=Invoke-RestMethod 'http://127.0.0.1:49351/health' -TimeoutSec 2 -MaximumRedirection 0; if($health.status -eq 'ok'){break}}catch{Start-Sleep -Milliseconds 400}
 }
 if((Get-NetTCPConnection -State Listen -LocalPort 49351 -LocalAddress '127.0.0.1').OwningProcess -ne $engine.Id){throw 'Unexpected process.'}
 if (Get-NetTCPConnection -State Listen -LocalPort 49352,49353 -EA SilentlyContinue) { throw 'Studio or agent bridge port is busy.' }
 $node=(Get-Command node.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
 $bridge=Start-Process $node -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -ArgumentList 'mcp-probe.cjs --serve' -PassThru
 $agentBridge=Start-Process $node -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -ArgumentList 'agent-bridge.cjs' -PassThru
 Start-Sleep -Milliseconds 500
 $ready=Invoke-RestMethod 'http://127.0.0.1:49353/health' -Headers @{Origin='http://tauri.localhost'} -TimeoutSec 5 -MaximumRedirection 0
 if($agentBridge.HasExited -or (Get-NetTCPConnection -State Listen -LocalPort 49353 -LocalAddress '127.0.0.1').OwningProcess -ne $agentBridge.Id){throw 'CLI bridge failed to bind.'}
 $app=Get-Process LuciStudio -EA SilentlyContinue | Where-Object Path -eq $appPath | Select-Object -First 1
 if(!$app){$app=Start-Process $appPath -WorkingDirectory $PSScriptRoot -PassThru}
 Write-Host "Local Qwen PID $($engine.Id) | Close LuciStudio to stop."
 $app.WaitForExit()
}finally{
 if($agentBridge -and !$agentBridge.HasExited){$agentBridge.Kill();$agentBridge.WaitForExit()}
 if($bridge -and !$bridge.HasExited){$bridge.Kill();$bridge.WaitForExit()}
 if(!$engine.HasExited){$engine.Kill();$engine.WaitForExit()}
}
