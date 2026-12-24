export const purposeMessages = [
  {
    heading: 'What one sale can do',
    text: 'The bowl you bring home might pay for the clay a potter needs for the next batch. We help artists find buyers so they can keep making a living in the places they call home.',
  },
  {
    heading: 'Time at the easel',
    text: 'A painter might return to the same hillside for weeks to catch a few minutes of morning light. When you buy the painting, you help pay for all those mornings.',
  },
  {
    heading: 'Who chose that red?',
    text: 'A single red thread runs through a field of indigo. You want to know more about the weaver. We put the artist’s name beside each work so you can follow that thread to the rest of the collection.',
  },
  {
    heading: 'See it in person',
    text: 'Walk around a bronze sculpture and a sliver of daylight between two figures can open into a wide arch. We help you find galleries and exhibitions where you can see what a photograph leaves out.',
  },
  {
    heading: 'Beyond opening night',
    text: 'A show may last a month. The studio rent comes due all year. We keep artists’ work in view between exhibitions so collectors can find them long after the gallery walls change.',
  },
  {
    heading: 'The one you remember',
    text: 'A print catches your eye on the last afternoon of a trip. Save it here and you can find the artist again, even if all you remember months later is a flock of cranes above a river.',
  },
];

export function renderAbout({ wordmark, title, artistOrigin, link }) {
  return `<article class="full-section inset purpose-essay">
    <header>
      <div><span class="eyebrow sun-brand">${wordmark}</span><h1>${title}</h1></div>
      <p>You have an hour in Taos before dinner. A small painting catches your eye through a gallery window. From the street you see a pale line of light between two hills. Up close, the light turns out to be a narrow strip of bare linen between two shades of green. You want to know who painted it and what else they’ve made. Our aim at ArtSouthwest is to help artists make a living in Taos and Santa Fe by turning moments of curiosity like this one into lasting relationships with collectors.</p>
    </header>

    <section>
      <h2>An artist’s year</h2>
      <div>
        <p>Our first question was how an arts festival in Taos could help local artists sell their work. For a few days, people who might otherwise pass each other on the street get to stand in front of the same painting and talk. What happens to that conversation when everyone goes home?</p>
        <p>Consider the months a printmaker might spend on a single edition. The printmaker buys paper and pays the studio rent long before the first sheet leaves the drying rack for the framer. The person who saw an early proof in October may be ready to buy a print in March. They need a way to find each other again.</p>
        <p>That’s why ArtSouthwest takes the form of a year-round guide. We want a visitor to be able to follow an artist’s work long after a show closes, and a neighbor to discover what’s happening in a gallery they walk past every week.</p>
      </div>
    </section>

    <section>
      <h2>A day shaped by art</h2>
      <div>
        <p>In Taos, the easel and tools at the ${link('/taos/experiences/couse-sharp-historic-site', 'Couse-Sharp Historic Site', 'essay-link')} give you a sense of how a painter arranged a day’s work. Across town, ${link('/taos/galleries/203-fine-art', '203 Fine Art', 'essay-link')} picks up the story with exhibitions of postwar and contemporary art.</p>
        <p>In Santa Fe, you can follow a single museum across two parts of the city. Start at the ${link('/santa-fe/experiences/nm-museum-art', 'New Mexico Museum of Art', 'essay-link')} near the Plaza and continue to ${link('/santa-fe/experiences/vladem', 'Vladem Contemporary', 'essay-link')} in the Railyard. Notice how the scale of a room changes the distance you choose to stand from a work.</p>
        <p>Even a good idea for an afternoon can come undone over a missed appointment or a late lunch. We choose places to eat and stay with the same care we give to galleries. A good recommendation explains why a stop belongs in your day and what you need to know before you go. The guide lets you save a few favorites, ${link('/routes', 'plan a route', 'essay-link')} and leave an hour free for the place you’d like to see twice.</p>
      </div>
    </section>

    <section>
      <h2>The pleasure of looking</h2>
      <div>
        <p>Anyone can begin with a question. How did the potter get that sheen? What disappears when you step back from a drawing? A child tracing a shape in the air can show an adult something they’ve missed. We want families to feel as welcome in the guide as people who have spent decades building a collection.</p>
        <p>We’d like to give more artists room to teach us how they look. A printmaker could show two proofs side by side and explain a change in pressure. A painter could tell us why they spent a morning taking color off a canvas. Learning to see those decisions gives us a better sense of the work behind a finished piece.</p>
      </div>
    </section>

    <section>
      <h2>Who tells the story</h2>
      <div>
        <p>The Southwest in our name tells you where we begin. What art here looks like is a question we leave open. A video installation belongs in that conversation as readily as a landscape painting.</p>
        <p>Artists choose the work they submit and the words they use to describe their practice. A curator reviews each submission before publication. Artists decide which contact details to share, and we respect the relationships they have with their galleries.</p>
        <p>That care extends to the places we recommend. Indigenous artists speak for themselves about their identities and affiliations. Each community sets its own boundaries around visits and photography. A place in our guide can be someone’s home, a place of worship or both.</p>
      </div>
    </section>

    <section>
      <h2>Living with a work</h2>
      <div>
        <p>Buying a first piece can begin with a very ordinary question. Will it fit above the table where I have breakfast? A collector looking from far away might ask to see the edge of a canvas or the back of a frame. We want people to know whom to ask, what the work costs and what it will take to bring it home. A conversation with the seller can settle the practical questions about availability and delivery while you decide how you feel about the piece.</p>
        <p>We owe artists the same clarity. Artists can submit work for free. They can review the listing terms before uploading a photo of each piece. While we test online checkout, buyers can contact the artist or gallery directly.</p>
        <p>Think again of that sliver of linen. You might see it every morning at breakfast. You might leave the painting in Taos and notice a line of light on the hills all the way home. Either way, you know the artist’s name. Our hope is that you’ll look for their next painting, and that the last one helped pay for the time to make it.</p>
      </div>
    </section>

    <nav aria-label="Explore ArtSouthwest">
      ${link('/taos', 'Explore Taos')}
      ${link('/santa-fe', 'Explore Santa Fe')}
      ${link(artistOrigin + '/?campaign=taos-artists', 'Artist Submissions', 'text-link', { newTab: true })}
    </nav>
  </article>`;
}
