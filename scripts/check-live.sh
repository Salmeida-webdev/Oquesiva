#!/usr/bin/env bash
set -euo pipefail
base="${1:-https://oquesiva-api.lmxsds.workers.dev}"
curl -fsS "$base/health"
echo
response=$(curl -fsS -H 'Content-Type: application/json' -d '{"email":"owner@oquesiva.demo","password":"Oquesiva@Demo2026!"}' "$base/auth/login")
token=$(printf %s "$response" | node -e 'let b="";process.stdin.on("data",x=>b+=x).on("end",()=>process.stdout.write(JSON.parse(b).token))')
curl -fsS -H "Authorization: Bearer $token" "$base/bootstrap" | node -e 'let b="";process.stdin.on("data",x=>b+=x).on("end",()=>{let d=JSON.parse(b);console.log(JSON.stringify({role:d.user.role,flows:d.flows.length,connections:d.connections.length,executions:d.executions.length}))})'
curl -fsS -H 'Content-Type: application/json' -H "Authorization: Bearer $token" -d '{}' "$base/auth/logout"
