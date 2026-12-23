import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {games} from '../src/lib/games.mjs'
const earn=readFileSync(new URL('../src/pages/earn.astro',import.meta.url),'utf8')
for(const game of games.filter(g=>g.seats||g.modes.includes('multiplayer'))){
 test(game.name+' advertises the same multiplayer mode in discovery and rewards',()=>{
  assert.ok(game.seats>=2)
  for(const mode of ['multiplayer','guest','free'])assert.ok(game.modes.includes(mode))
  assert.match(game.kind,/Multiplayer/)
  assert.doesNotMatch(game.entry,/both modes/i)
  const section=earn.split('id="'+game.id+'">')[1].split('</section>')[0]
  assert.ok(section.includes("multiplayer('"+game.id+"')"))
  assert.match(section,/Multiplayer · Free/)
  assert.doesNotMatch(section,/placeholder|coming soon/i)
 })
}
