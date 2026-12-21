import { site } from './site';

/*
 * Facts for search engines, in the schema.org vocabulary. They only repeat what the
 * pages already say. Pages pass these to Base.astro as `schema`.
 */
const home = 'https://www.jadevega.com/';
export const artistId = `${home}#artist`;

export const artist = (image?: string) => ({
	'@type': 'Person',
	'@id': artistId,
	name: site.name,
	jobTitle: site.role,
	description: site.description,
	url: home,
	...(image && { image }),
	sameAs: [site.instagram.url],
	alumniOf: { '@type': 'CollegeOrUniversity', name: 'University of California, Davis' },
	knowsAbout: ['Printmaking', 'Painting', 'Sculpture', 'Artist books'],
});

export const website = {
	'@type': 'WebSite',
	'@id': `${home}#website`,
	name: site.name,
	url: home,
	about: { '@id': artistId },
};
