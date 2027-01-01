import type { Layout, Theme } from "./design";
export { themes, type Theme } from "./design";

export type Report = {
  ratios: [number, number, number];
  segments: { text: string; label: 0 | 1 | 2; conf?: number }[];
};

export type Delivery = {
  appId?: string;
  sentAt?: number;
  mediaId: string;
  publishId?: string;
  status?: number;
  url?: string;
};

export type Draft = {
  id: string;
  title: string;
  author: string;
  markdown: string;
  theme: Theme;
  layout?: Layout;
  updated: number;
  assets: Record<string, string>;
  cover: string;
  digest: string;
  report?: Report;
  delivery?: Delivery;
  deliveries?: (Delivery & {title:string})[];
  versions?: Revision[];
  folder?: string;
  tags?: string[];
  deletedAt?: number;
  revision?: string;
  savedBy?: string;
};

export type Revision = Pick<Draft, "title" | "author" | "markdown" | "digest" | "theme" | "layout" | "cover" | "updated">;

export const sampleImage = "misty-lake.jpg";

export function newDraft(sample = false, chinese = false): Draft {
  return {
    id: crypto.randomUUID(),
    title: sample ? (chinese ? "在湖边，学会慢下来" : "The Art of Slowing Down") : "",
    author: sample ? (chinese ? "陈米娅" : "Mia Chen") : "",
    markdown: sample ? (chinese ? chineseSample : sampleText) : "",
    updated: Date.now(),
    theme: "Jade",
    layout: {},
    cover: sample ? sampleImage : "",
    assets: sample ? { [sampleImage]: "/" + sampleImage } : {},
    digest: "",
  };
}

const chineseSample = `![湖上的清晨](misty-lake.jpg)

以前，我总拿划掉了多少条待办事项，来衡量一天过得好不好。直到有一回，我在湖边住了一个星期，**哪儿也不用赶着去**。

## 清晨换了个节奏

第一天，我还是习惯性地六点就醒了。我泡好咖啡，端到水边，看着一条小船慢慢划进雾里。

> 一杯咖啡还没喝完，我就忘了去看时间。

到了第三天早上，我把手机留在了屋里。光听松涛声，就能猜出风是从哪边吹来的。

## 想留下的几个小习惯

回城以后，我试着给自己留一点空闲，从三件小事开始。

- 坐在窗边喝完早上的第一杯咖啡。
- 出门散步时，把耳机留在家里。
- 两场约会之间，给自己留点时间。

日子照样忙。有时我还是一边在厨房找钥匙，一边站着喝咖啡。不过，偶尔我也会注意到一些从前总错过的小事。

昨天，一只麻雀正想叼起一根比自己长一倍的树枝。我站在原地，一直等到它找到窍门，扑棱着翅膀飞走。`;

export const sampleText = `![Morning on the lake](misty-lake.jpg)

For years, I measured a good day by how much I got done. Then I spent a week by a lake with **nowhere to be**.

## A different kind of morning

On the first day, I woke up at six out of habit. I made coffee, took it down to the water, and watched a little boat drift through the mist.

> Somewhere between the first sip and the last, I stopped thinking about the time.

By the third morning, I'd left my phone in the cabin. I could tell which way the wind was blowing by the sound of the pines.

## Small rituals worth keeping

Back in the city, I started with three small changes:

- Drink the first coffee of the day by the window.
- Take a walk without headphones.
- Leave a little space between appointments.

The mornings still get busy. Some days I drink my coffee standing in the kitchen, looking for my keys. But every so often I catch a small detail I would have missed a month ago.

Yesterday it was a sparrow trying to carry a twig twice its size. I stayed until it figured out how.`;
