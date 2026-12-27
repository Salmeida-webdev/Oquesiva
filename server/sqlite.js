import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
export function localDatabase(path=':memory:'){
 let raw=new DatabaseSync(path);raw.exec('PRAGMA foreign_keys=ON');
 class Statement{
 constructor(sql,args=[]){this.sql=sql;this.args=args}
 bind(...args){return new Statement(this.sql,args.map(v=>v===undefined?null:v))}
 async first(){return raw.prepare(this.sql).get(...this.args)||null}
 async all(){return {results:raw.prepare(this.sql).all(...this.args)}}
 async run(){return raw.prepare(this.sql).run(...this.args)}
 }
 return {prepare:sql=>new Statement(sql),async batch(stmts){raw.exec('BEGIN');try{let r=[];for(let s of stmts)r.push(await s.run());raw.exec('COMMIT');return r}catch(e){raw.exec('ROLLBACK');throw e}},exec:sql=>raw.exec(sql),close:()=>raw.close()};
}
export function migrate(db){for(let f of ['0001_schema.sql','0002_demo.sql'])db.exec(readFileSync(new URL('../migrations/'+f,import.meta.url),'utf8'))}
