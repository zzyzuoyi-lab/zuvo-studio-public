# Brief and narrative

## 1. The contract — six questions before any slide

| Question | Example answer |
|---|---|
| **Audience**: who, what do they already know, what do they care about? | 硬件评审组，懂电源基础，关心成本与风险 |
| **Intent**: what must the deck do? It can be several things, in order. | 先解释差异，再推动一个选型决定 |
| **Outcome**: what will they know, decide or do afterwards? | 同意在 10kW 以上项目评估 800V |
| **Core message**: the one sentence that must survive | 高功率场景下电流与线损决定架构选择 |
| **Delivery**: presenter-led, read alone, or both? Room size? Time? | 投屏讲解 15 分钟，会后发给缺席者 |
| **Afterlife**: what happens to the file? | 进入评审记录 |

Infer what you can. Ask only for answers that would change the outline.

## 2. Intent decides what the outline must contain

| If the intent includes | The outline must have |
|---|---|
| Inform | the facts plus why each matters to this audience |
| Explain | the mechanism, made traceable step by step |
| Persuade | the claim, the evidence, and the strongest objection answered |
| Decide | an explicit ask, the options, the criteria, the trade-offs, the cost of waiting |
| Align | a shared frame, priorities, owners, next steps |
| Teach | prerequisites, an ordered sequence, a worked example |
| Report | baseline, progress, variance, risks, owners |

## 3. Reading mode decides how much goes on a page

| Mode | When | Page grammar |
|---|---|---|
| `presentation` | projected, presenter talks | one claim per page, big visual or number, keywords; put the explanation in notes |
| `balanced` (default) | projected **and** sent around | one claim plus concise evidence; short lists only for truly parallel items |
| `text` | read alone, review, archive | full sentences, tables, captions; fewer, fuller pages |

## 4. Titles are assertions

- ✅ "10kW 以上，800V 的端到端效率优势扩大" — the reader gets the point from the title alone.
- ❌ "效率对比" / "背景" / "数据分析" — topic labels make the audience do the work.
- If you cannot write the assertion, you do not yet know what the page is for. Go back to the brief.
- Read only the titles, in order: they should tell the whole story.

## 5. Every page has a job and a rhythm tag

Tag each page `anchor` (cover, section, ending), `dense` (evidence, comparison) or `breathing` (one number, one quote, a pause).
- Avoid three `dense` pages in a row that share the same layout. Vary the form, or insert a `breathing` page.
- A section entry should look visibly different from the content pages around it.
- Choose the form from the relationship in the content (see layouts.md §2), never from what was used on the previous page.

## 6. Cover and closing

- **Cover**: lead with one concrete hook: the strongest number, claim or tension. Don't just repeat the file name. The cover is an `anchor`, not a content page.
- **Closing**: when the deck ends with a conclusion, end on the takeaway or the decision ask. If something is still open, add the next step and an owner. Never end on "谢谢" alone, a contact-only page, or a copy of the cover.

## 7. Outline message format

Post this with `post_message` before building:

```
大纲（balanced · 6 页）
P1 anchor  封面：48V 与 800V 供电架构对比 —— 钩子：40kW 时 48V 母线电流 833A
P2 dense   负载功率上升，让母线电流和线损成为瓶颈 —— 关键数字 + 三个驱动因素
P3 dense   两种架构的核心差异在于电流大小与转换级数 —— 对比表
P4 dense   10kW 以上，800V 端到端效率优势扩大 —— 折线图 + 结论侧栏
P5 breathing 电压升高 16.7 倍，线损降到约 1/280 —— 流程条 + 公式
P6 anchor  按功率与距离选择架构 —— 三张决策卡 + 待核算项
```
