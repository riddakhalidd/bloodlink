// "Sara Malik" is shown to the public as "Sara M."
const shortName = (name) => {
  const [first, ...rest] = name.split(' ');
  return rest.length ? `${first} ${rest.at(-1)[0]}.` : first;
};

module.exports = { shortName };
