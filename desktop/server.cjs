const agent=require('../backend/server.cjs');
function createServer(options={}){return agent.createServer({...options,serveUi:true})}
if(require.main===module)agent.start({serveUi:true,port:3210}).catch(error=>{console.error('KAIROZ startup:',error.message);process.exitCode=1});
module.exports={createServer};
