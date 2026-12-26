// Moves the clock of the process, its worker threads included, by a fixed number of seconds, for measuring: libfaketime makes the server several times slower, this does not.
const off=Number(process.env.SHIFT_BY||0)*1000; if(off){ const R=Date; class D extends R{ constructor(...a){ a.length?super(...a):super(R.now()+off); } static now(){ return R.now()+off; } } globalThis.Date=D; }
