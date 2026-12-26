// the first page after a start, looked at before the week begins
await page.goto(B+'/_console/'); await page.locator('input[type=password]').waitFor({timeout:40000}); await wait(6000); console.log('the sign-in page is there');
