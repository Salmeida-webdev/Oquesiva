#!/usr/bin/env bash
set -euo pipefail
base=https://oquesiva-api.lmxsds.workers.dev
login=$(curl -fsS -H 'Content-Type: application/json' -d '{"email":"owner@oquesiva.demo","password":"Oquesiva@Demo2026!"}' "$base/auth/login")
token=$(printf %s "$login" | node -e 'let b="";process.stdin.on("data",x=>b+=x).on("end",()=>process.stdout.write(JSON.parse(b).token))')
boot=$(curl -fsS -H "Authorization: Bearer $token" "$base/bootstrap")
flow=$(printf %s "$boot" | node -e 'let b="";process.stdin.on("data",x=>b+=x).on("end",()=>process.stdout.write(JSON.parse(b).flows.find(f=>f.name==="Novo pedido para o ERP").id))')
result=$(curl -fsS -H "Authorization: Bearer $token" -H 'Content-Type: application/json' -d '{"key":"live-verification","input":{"customer_name":"Teste","order_id":"TEST-001","total_amount":100}}' "$base/flows/$flow/run")
eid=$(printf %s "$result" | node -e 'let b="";process.stdin.on("data",x=>b+=x).on("end",()=>process.stdout.write(JSON.parse(b).id))')
sleep 2
curl -fsS -H "Authorization: Bearer $token" "$base/executions/$eid" | node -e 'let b="";process.stdin.on("data",x=>b+=x).on("end",()=>{let d=JSON.parse(b);console.log(JSON.stringify({status:d.status,steps:d.steps?.length,error:d.error}))})'
curl -fsS -H "Authorization: Bearer $token" -H 'Content-Type: application/json' -d '{}' "$base/auth/logout"
