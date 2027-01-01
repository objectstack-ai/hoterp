# lim.py : tmp/lim-ctl.json, a copy of the fast build for turns.mjs. The costing jobs do something only when the item CTL says so in its name: "<day|night> <turns> <runs>".
# A run is over, as when its time is, before an order of a circle when it has had that many turns. Nothing else differs
import json
d=json.load(open('/home/claude/acc/fast.json'))
for j in d['jobs']:
  if j['name'] in('erp_work_out_costs','erp_work_out_costs_again'):
    s=j['body']['source']
    def r(a,b):
      global s
      assert s.count(a)==1,(a,s.count(a)); s=s.replace(a,b)
    r('if (Date.now() > until) return timeIsUp();\n      const { orders: these, items } = work.get(level);','if (Date.now() > until || level % 1 === 0.5 && turnsHad >= turnsMost && work.get(level).orders.size) { turnsOver = true; return timeIsUp(); }\n      if (level % 1 === 0.5 && work.get(level).orders.size) turnsHad++;\n      const { orders: these, items } = work.get(level);')
    r('while (await valueAll(run)) {\n      if (Date.now() > until || run.failure) break;','while (await valueAll(run)) {\n      if (turnsOver || Date.now() > until || run.failure) break;')
    r('var workOutAll = async (ctx, { before, again }) => {','''var turnsHad = 0, turnsMost = 1e9, turnsOver = false;
  var workOutAll = async (ctx, how) => {
    const [ctl] = await ctx.api.object('erp_item').find({ where: { code: 'CTL' }, fields: ['id', 'name'], limit: 1 });
    if (!ctl) return;
    const [who, most, left] = ctl.name.split(' ');
    if ((who === 'night') !== !!how.again || !(Number(left) > 0)) return;
    turnsHad = 0; turnsOver = false; turnsMost = Number(most);
    let said = 'ok';
    try { await workOutAllOf(ctx, how); } catch (e) { said = 'failed'; }
    await ctx.api.object('erp_item').update({ name: [who, most, Number(left) - 1, said, turnsHad, turnsOver].join(' ') }, { multi: true, where: { id: ctl.id } });
  };
  var workOutAllOf = async (ctx, { before, again }) => {''')
    j['body']['source']=s; j['schedule']['expression']['source']='*/2 * * * * *'
json.dump(d,open('/home/claude/acc/tmp/lim-ctl.json','w'))
