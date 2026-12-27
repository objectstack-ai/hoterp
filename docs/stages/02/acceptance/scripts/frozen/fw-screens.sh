#!/bin/bash
# a customer's first weeks on the screens, on a new installation: two weeks of work first, then what the acceptance record calls "not verified"
cd /home/user/acc; export DB=fww O=http://localhost:8150 B=http://localhost:8150 T=280; node s2/walk-data.mjs
st() { p=$1; s=$2; shift 2; echo "=== $s $* ($p)"; env STEP=$s "$@" ./uis.sh fw-$p s2/walk.js 2>&1; }
st sara sell; st paul low; st paul low2; st paul buyfor
st cody deliver DAY=-11 'QTY={"0":"4","1":"1","2":"1.5"}'; st cody receive FROM=IRON DAY=-9; st cody receive FROM=JOIN DAY=-9
st cody-phone deliver DAY=-8 'QTY={"0":"6"}'; st cody deliver DAY=-5
st sara back; st cody postback; st paul tosupplier; st martin postsupplier; st sara end; echo WEEKS DONE
r() { echo "=== $*"; p=$1; f=$2; shift 2; env "$@" ./uis.sh fw-$p fw/$f 2>&1; }
r olive user.js; r vera vera.js
r olive header1.js "PAGE=Order Confirmation"; r olive header2.js "PAGE=Order Confirmation" "HEAD=Cove Joinery, 4 Quay, Cove CV1 2AB"
r keira prices.js WHO=keira.lund; r paul prices.js WHO=paul.wick; r sara noprice.js WHO=sara.lane; r paul noprice.js WHO=paul.wick
C="where status='confirmed'"
r sara paper.js TAG=en-so WHO=sara.lane OBJ=erp_sales_order "BTN=Print Confirmation" "WHERE=$C"
z() { r "$1" paper.js LOC=zh-CN TAG=zh-$2 WHO=$3 OBJ=$4 BTN=$5 "WHERE=$6"; }
z zsara so sara.lane erp_sales_order 打印订单确认书 "where status in ('confirmed','closed')"
z zcody dn cody.marsh erp_delivery 打印送货单 "where kind='delivery' and status='posted'"
z zcody ps cody.marsh erp_delivery 打印拣货单 "where kind='delivery'"
z zpaul po paul.wick erp_purchase_order "打印订单" "where status<>'draft'"
r martin reverse.js; echo ALL DONE
