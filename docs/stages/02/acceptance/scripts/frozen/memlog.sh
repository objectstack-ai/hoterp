#!/bin/bash
# memlog.sh <file> : every 10 s the memory (MB) of every server process of ObjectStack, biggest first
while :; do echo "$(date -u +%T) $(ps -eo rss,args | grep '@objectstack/cli' | grep -v grep | sort -rn | awk '{printf "%d ",$1/1024}')"; sleep 10; done >> $1
