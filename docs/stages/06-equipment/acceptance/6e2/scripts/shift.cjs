// Moves the clock of the process by a fixed offset, for measuring: libfaketime makes the server several times slower, this does not.
const to=process.env.SHIFT_TO; if(to){ const R=Date, off=R.parse(to)-R.now(); class D extends R{ constructor(...a){ a.length?super(...a):super(R.now()+off); } static now(){ return R.now()+off; } } globalThis.Date=D; }
