import test from 'node:test';
import assert from 'node:assert/strict';
import { findGroup, staleTitles, tabIdsByGroupName } from '../grouping.js';

const names = (...urls) => [...tabIdsByGroupName(urls.map((url, id) => ({ id, url }))).keys()];

test('tabs from the same site share a group', () => {
  const tabs = [
    { id: 1, url: 'https://github.com/a' },
    { id: 2, url: 'https://www.youtube.com/' },
    { id: 3, url: 'http://gist.github.com/b' },
  ];
  assert.deepEqual([...tabIdsByGroupName(tabs)], [['Github', [1, 3]], ['Youtube', [2]]]);
});

test('non-web, pinned and URL-less tabs are not grouped', () => {
  assert.deepEqual(names('chrome://newtab/', 'about:blank', 'file:///tmp/a.html', 'not a url', undefined), []);
  assert.equal(tabIdsByGroupName([{ id: 1, url: 'https://github.com/', pinned: true }]).size, 0);
});

test('a hostname without dots is used as it is', () => {
  assert.deepEqual(names('http://localhost:3000/'), ['Localhost']);
});

test('sites under a two-part ending are named after the part before it', () => {
  assert.deepEqual(names('https://www.bbc.co.uk/news', 'https://amazon.co.uk/', 'https://shop.example.com.au/'), ['Bbc', 'Amazon', 'Example']);
});

test('sites on a shared hosting domain are separate from each other and from the host', () => {
  assert.deepEqual(names('https://alice.github.io/', 'https://bob.github.io/', 'https://github.com/'), ['Alice', 'Bob', 'Github']);
});

test('a site has the same name whatever its ending or subdomain', () => {
  assert.deepEqual(names('https://amazon.com/', 'https://amazon.co.uk/', 'https://smile.amazon.de/'), ['Amazon']);
});

test('a site that is itself a shared ending still gets a name', () => {
  assert.deepEqual(names('https://www.gov.uk/', 'https://github.io/', 'https://t.co/'), ['Gov', 'Github', 'T']);
});

test('each IP address is its own site', () => {
  assert.deepEqual(names('http://192.168.1.1/', 'http://10.0.1.7:8080/', 'http://[::1]/'), ['192.168.1.1', '10.0.1.7', '[::1]']);
});

test('a group is found by the name in its title', () => {
  const groups = [{ id: 1, title: 'Github' }, { id: 2, title: 'Github [12]' }, { id: 3 }];
  assert.equal(findGroup(groups, 'Github').id, 2);
  assert.equal(findGroup(groups, 'Youtube'), undefined);
});

test('only groups whose title is out of date are changed', () => {
  const groups = [{ id: 1, title: 'Github [3]' }, { id: 2, title: 'Youtube [1]' }];
  const tabs = [
    { id: 1, groupId: 1, url: 'https://github.com/' },
    { id: 2, groupId: 1, url: 'https://github.com/' },
    { id: 3, groupId: 2, url: 'https://youtube.com/' },
    { id: 4, groupId: -1, url: 'https://github.com/' },
  ];
  assert.deepEqual(staleTitles(groups, tabs), [{ groupId: 1, title: 'Github [2]' }]);
});

test('a group is named after its most common site and counts every tab', () => {
  const tabs = [
    { id: 1, groupId: 1, url: 'https://github.com/' },
    { id: 2, groupId: 1, url: 'https://youtube.com/a' },
    { id: 3, groupId: 1, url: 'https://youtube.com/b' },
    { id: 4, groupId: 1, url: 'chrome://settings/' },
  ];
  assert.deepEqual(staleTitles([{ id: 1, title: 'Work' }], tabs), [{ groupId: 1, title: 'Youtube [4]' }]);
});

test('a group with no web pages is called Group', () => {
  const tabs = [{ id: 1, groupId: 1, url: 'chrome://settings/' }];
  assert.deepEqual(staleTitles([{ id: 1, title: '' }], tabs), [{ groupId: 1, title: 'Group [1]' }]);
});

test('a group without tabs is left alone', () => {
  assert.deepEqual(staleTitles([{ id: 1, title: 'Github [1]' }], []), []);
});
