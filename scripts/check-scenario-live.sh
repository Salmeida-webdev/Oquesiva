#!/usr/bin/env bash
set -euo pipefail
base=https://oquesiva-api.lmxsds.workers.dev
login=$(curl -fsS "$base/auth/login" -H 'Content-Type: application/json' -d '{"email":"owner@oquesiva.demo","password":"Oquesiva@Demo2026!"}')
token=$(printf %s "$login" | node -e 'let b="";process.stdin.on("data",x=>b+=x).on("end",()=>process.stdout.write(JSON.parse(b).token))')
curl -fsS "$base/sandbox/scenario" -H "Authorization: Bearer $token" -H 'Content-Type: application/json' -d '{}'
echo
for i in $(seq 1 20); do
 result=$(curl -fsS "$base/bootstrap" -H "Authorization: Bearer $token" | node -e 'let b="";process.stdin.on("data",x=>b+=x).on("end",()=>{let d=JSON.parse(b),r=d.stats.reduce((a,x)=>(a[x.status]=x.n,a),{});console.log(JSON.stringify(r))})')
 echo "$result"
 if printf %s "$result" | node -e 'let b="";process.stdin.on("data",x=>b+=x).on("end",()=>process.exit((JSON.parse(b)["concluída"]||0)>=144?0:1))'; then break; fi
 sleep 3
done
curl -fsS "$base/auth/logout" -H "Authorization: Bearer $token" -H 'Content-Type: application/json' -d '{}'
