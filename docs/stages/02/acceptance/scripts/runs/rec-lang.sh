#!/bin/bash
cd /home/user/acc; export DB=c3 O=http://localhost:8142 B=http://localhost:8142 T=900
(LOC=zh-CN WHO=sara.lane ./uis.sh la-zh-sara s2/lang.js > rec/lang-zh-sara.txt 2>&1; LOC=zh-CN WHO=paul.wick ./uis.sh la-zh-paul s2/lang.js > rec/lang-zh-paul.txt 2>&1) & (WHO=martin.voss ./uis.sh la-en-martin s2/lang.js > rec/lang-en-martin.txt 2>&1; LOC=zh-CN WHO=cody.marsh ./uis.sh la-zh-cody-phone s2/lang.js > rec/lang-zh-cody.txt 2>&1) & wait
